<?php

namespace Tests\Feature;

trait VerifiesDesktopConnection
{
    private bool $desktopKeySet = false;

    protected function verifyDesktop(array $server = []): void
    {
        $this->withServerVariables(array_replace([
            'BOETHEOS_DESKTOP_VERIFIED' => '1',
            'REMOTE_ADDR' => '127.0.0.1',
        ], $server));

        if ($this->desktopKeySet) {
            return;
        }
        $this->desktopKeySet = true;
        $previous = getenv('BOETHEOS_DESKTOP_KEY', true);
        putenv('BOETHEOS_DESKTOP_KEY=test-only');
        $this->beforeApplicationDestroyed(static function () use ($previous): void {
            putenv($previous === false ? 'BOETHEOS_DESKTOP_KEY' : 'BOETHEOS_DESKTOP_KEY='.$previous);
        });
    }
}
