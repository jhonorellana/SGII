<?php

namespace App\Services;

use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Log;
use Symfony\Component\Process\Process;

class DatabaseBackupService
{
    /**
     * Directorio por defecto para almacenar las copias de seguridad .zip
     */
    protected string $backupDir = 'C:\\PROYECTOS\\DescargaDiaria\\backups';

    public function __construct()
    {
        $this->ensureDirectoryExists($this->backupDir);
    }

    /**
     * Garantiza la existencia del directorio de destino
     */
    protected function ensureDirectoryExists(string $path): void
    {
        if (!file_exists($path)) {
            @mkdir($path, 0777, true);
        }
    }

    /**
     * Localiza el ejecutable mysqldump en el sistema
     */
    protected function getMysqldumpPath(): string
    {
        $possiblePaths = [
            'C:\\xampp\\mysql\\bin\\mysqldump.exe',
            'C:\\Program Files\\MySQL\\MySQL Workbench 8.0 CE\\mysqldump.exe',
            'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe',
            'C:\\Program Files\\MySQL\\MySQL Server 5.7\\bin\\mysqldump.exe',
            'C:\\laragon\\bin\\mysql\\mysql-8.0.30-winx64\\bin\\mysqldump.exe',
            'C:\\wamp64\\bin\\mysql\\mysql8.0.31\\bin\\mysqldump.exe'
        ];

        foreach ($possiblePaths as $path) {
            if (file_exists($path)) {
                return $path;
            }
        }

        return 'mysqldump';
    }

    /**
     * Genera backup en formato .zip de la base de datos solicitada ('inversion', 'sipro_desa' o ambos)
     */
    public function generateBackup(string $target = 'both'): array
    {
        // Evitar que PHP corte el respaldo a los 60s (max_execution_time por defecto)
        @set_time_limit(300);
        @ini_set('max_execution_time', '300');

        $totalStart = microtime(true);
        $results = [];

        if ($target === 'inversion' || $target === 'both') {
            $results['inversion'] = $this->backupSingleDatabase('mysql_inversion', 'inversion');
        }

        if ($target === 'sipro_desa' || $target === 'both') {
            $results['sipro_desa'] = $this->backupSingleDatabase('mysql', 'sipro_desa');
        }

        $allSuccess = !empty($results);
        $errorSummaries = [];
        foreach ($results as $dbKey => $res) {
            if (!$res['success']) {
                $allSuccess = false;
                $detail = $res['error'] ?? $res['output'] ?? $res['message'] ?? 'Error desconocido';
                $errorSummaries[] = "{$dbKey}: {$detail}";
            }
        }

        $summaryMessage = $allSuccess
            ? "Copias de seguridad .zip generadas exitosamente en {$this->backupDir}"
            : 'Falló el respaldo de BD — ' . implode(' | ', $errorSummaries);

        return [
            'success' => $allSuccess,
            'message' => $summaryMessage,
            'backup_dir' => $this->backupDir,
            'timestamp' => date('Y-m-d H:i:s'),
            'tiempo_total_segundos' => round(microtime(true) - $totalStart, 2),
            'backups' => $results
        ];
    }

    /**
     * Procesa la copia de seguridad de una sola base de datos y genera su .zip
     */
    protected function backupSingleDatabase(string $connectionName, string $defaultDbName): array
    {
        $startTime = microtime(true);
        $config = Config::get("database.connections.{$connectionName}", []);

        $dbHost = $config['host'] ?? '127.0.0.1';
        $dbPort = $config['port'] ?? '3306';
        $dbName = $config['database'] ?? $defaultDbName;
        $dbUser = $config['username'] ?? 'root';
        $dbPass = $config['password'] ?? '';

        $timestamp = date('Ymd_His');
        $baseFilename = "backup_{$dbName}_{$timestamp}";
        $sqlPath = $this->backupDir . DIRECTORY_SEPARATOR . "{$baseFilename}.sql";
        $zipPath = $this->backupDir . DIRECTORY_SEPARATOR . "{$baseFilename}.zip";

        if (!is_dir($this->backupDir) || !is_writable($this->backupDir)) {
            $errMsg = "El directorio de destino no existe o no tiene permisos de escritura: {$this->backupDir}";
            Log::error("Backup {$dbName}: {$errMsg}");
            return [
                'success' => false,
                'database' => $dbName,
                'stage' => 'directorio',
                'exit_code' => -1,
                'message' => $errMsg,
                'error' => $errMsg,
                'output' => $errMsg,
                'tiempo_ejecucion_segundos' => round(microtime(true) - $startTime, 2)
            ];
        }

        $mysqldump = $this->getMysqldumpPath();
        $processEnv = $this->getProcessEnvironment();

        // Construir argumentos de mysqldump usando Symfony Process (sin problemas de comillas en cmd.exe)
        $dumpArgs = [
            $mysqldump,
            "--host={$dbHost}",
            "--port={$dbPort}",
            "--user={$dbUser}",
        ];
        if ($dbPass !== '') {
            $dumpArgs[] = "--password={$dbPass}";
        }
        $dumpArgs = array_merge($dumpArgs, [
            '--routines',
            '--triggers',
            '--quick',
            '--single-transaction',
            "--result-file={$sqlPath}",
            $dbName,
        ]);

        // Ejecutar mysqldump capturando exit code y stderr real
        $dumpStart = microtime(true);
        $sqlExitCode = -1;
        $outputSql = '';
        try {
            $dumpProcess = new Process($dumpArgs, null, $processEnv);
            $dumpProcess->setTimeout(240);
            $dumpProcess->run();
            $sqlExitCode = $dumpProcess->getExitCode() ?? -1;
            $stderr = trim($dumpProcess->getErrorOutput());
            $stdout = trim($dumpProcess->getOutput());
            $outputSql = trim(implode("\n", array_filter([$stderr, $stdout])));
        } catch (\Throwable $e) {
            $outputSql = $e->getMessage();
        }
        $dumpSeconds = round(microtime(true) - $dumpStart, 2);

        if ($sqlExitCode !== 0 || !file_exists($sqlPath) || filesize($sqlPath) === 0) {
            if (file_exists($sqlPath)) {
                @unlink($sqlPath);
            }
            $techError = $outputSql !== ''
                ? $outputSql
                : "mysqldump terminó con código {$sqlExitCode} y no generó archivo SQL válido (binario: {$mysqldump}).";
            Log::error("Error ejecutando mysqldump para {$dbName} (exit={$sqlExitCode}): {$techError}");
            return [
                'success' => false,
                'database' => $dbName,
                'stage' => 'mysqldump',
                'exit_code' => $sqlExitCode,
                'mysqldump_path' => $mysqldump,
                'tiempo_dump_segundos' => $dumpSeconds,
                'tiempo_ejecucion_segundos' => round(microtime(true) - $startTime, 2),
                'message' => "Error en volcado SQL (mysqldump) de '{$dbName}' (código {$sqlExitCode}).",
                'error' => $techError,
                'output' => $techError
            ];
        }

        $sqlSizeBytes = filesize($sqlPath);

        // Comprimir archivo .sql en .zip usando PowerShell sin cargar perfil (-NoProfile -NonInteractive)
        $zipStart = microtime(true);
        $zipExitCode = -1;
        $outputZip = '';
        $psSqlPath = str_replace("'", "''", $sqlPath);
        $psZipPath = str_replace("'", "''", $zipPath);
        try {
            $zipProcess = new Process([
                'powershell',
                '-NoProfile',
                '-NonInteractive',
                '-Command',
                "Compress-Archive -Path '{$psSqlPath}' -DestinationPath '{$psZipPath}' -Force"
            ], null, $processEnv);
            $zipProcess->setTimeout(240);
            $zipProcess->run();
            $zipExitCode = $zipProcess->getExitCode() ?? -1;
            $stderr = trim($zipProcess->getErrorOutput());
            $stdout = trim($zipProcess->getOutput());
            $outputZip = trim(implode("\n", array_filter([$stderr, $stdout])));
        } catch (\Throwable $e) {
            $outputZip = $e->getMessage();
        }
        $zipSeconds = round(microtime(true) - $zipStart, 2);

        // Eliminar archivo .sql temporal siempre
        if (file_exists($sqlPath)) {
            @unlink($sqlPath);
        }

        if ($zipExitCode !== 0 || !file_exists($zipPath) || filesize($zipPath) === 0) {
            $techError = $outputZip !== ''
                ? $outputZip
                : "Compress-Archive terminó con código {$zipExitCode} sin generar un archivo .zip válido.";
            Log::error("Error comprimiendo .zip para {$dbName} (exit={$zipExitCode}): {$techError}");
            return [
                'success' => false,
                'database' => $dbName,
                'stage' => 'compress',
                'exit_code' => $zipExitCode,
                'sql_size_bytes' => $sqlSizeBytes,
                'sql_size_human' => $this->formatBytes($sqlSizeBytes),
                'tiempo_dump_segundos' => $dumpSeconds,
                'tiempo_zip_segundos' => $zipSeconds,
                'tiempo_ejecucion_segundos' => round(microtime(true) - $startTime, 2),
                'message' => "Se generó el SQL ({$this->formatBytes($sqlSizeBytes)}) pero falló la compresión a .zip para '{$dbName}' (código {$zipExitCode}).",
                'error' => $techError,
                'output' => $techError
            ];
        }

        $executionTime = round(microtime(true) - $startTime, 2);
        $fileSizeBytes = filesize($zipPath);

        return [
            'success' => true,
            'database' => $dbName,
            'stage' => 'completed',
            'exit_code' => 0,
            'zip_filename' => "{$baseFilename}.zip",
            'zip_path' => $zipPath,
            'sql_size_bytes' => $sqlSizeBytes,
            'sql_size_human' => $this->formatBytes($sqlSizeBytes),
            'size_bytes' => $fileSizeBytes,
            'size_human' => $this->formatBytes($fileSizeBytes),
            'tiempo_dump_segundos' => $dumpSeconds,
            'tiempo_zip_segundos' => $zipSeconds,
            'tiempo_ejecucion_segundos' => $executionTime,
            'message' => "Backup de '{$dbName}' guardado en {$baseFilename}.zip ({$this->formatBytes($fileSizeBytes)} en {$executionTime}s)."
        ];
    }

    /**
     * Garantiza las variables de entorno críticas de Windows (SystemRoot, WINDIR, TEMP, PATH, ComSpec)
     * en subprocesos lanzados vía Symfony Process desde un servidor HTTP (donde $_SERVER no incluye
     * SystemRoot y Winsock falla con error 10106 "Can't create TCP/IP socket").
     */
    protected function getProcessEnvironment(): array
    {
        $env = getenv();
        if (!is_array($env)) {
            $env = [];
        }

        if (DIRECTORY_SEPARATOR === '\\') {
            $hasKey = static function (array $arr, string $name): bool {
                foreach ($arr as $k => $v) {
                    if (strcasecmp((string)$k, $name) === 0 && $v !== '' && $v !== false) {
                        return true;
                    }
                }
                return false;
            };

            $systemRoot = getenv('SystemRoot') ?: getenv('WINDIR') ?: 'C:\\Windows';
            $tempDir = getenv('TEMP') ?: getenv('TMP') ?: sys_get_temp_dir();

            $required = [
                'SystemRoot' => $systemRoot,
                'WINDIR' => $systemRoot,
                'SystemDrive' => substr($systemRoot, 0, 2) ?: 'C:',
                'ComSpec' => $systemRoot . '\\system32\\cmd.exe',
                'TEMP' => $tempDir,
                'TMP' => $tempDir,
            ];

            foreach ($required as $key => $val) {
                if (!$hasKey($env, $key)) {
                    $env[$key] = $val;
                }
            }
        }

        return $env;
    }

    /**
     * Formateador auxiliar de bytes
     */
    protected function formatBytes(int $bytes): string
    {
        if ($bytes === 0) return '0 B';
        $k = 1024;
        $sizes = ['B', 'KB', 'MB', 'GB'];
        $i = (int) floor(log($bytes) / log($k));
        return round($bytes / pow($k, $i), 2) . ' ' . $sizes[$i];
    }
}
