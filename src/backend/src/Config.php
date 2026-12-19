<?php
declare(strict_types=1);

namespace Kampy;

final class Config
{
    private array $fileValues;

    public function __construct(string $path)
    {
        $this->fileValues = is_file($path) ? (parse_ini_file($path, false, INI_SCANNER_RAW) ?: []) : [];
    }

    public function get(string $key, string $default = ''): string
    {
        $environmentValue = getenv($key);
        return $environmentValue !== false ? $environmentValue : ($this->fileValues[$key] ?? $default);
    }
}
