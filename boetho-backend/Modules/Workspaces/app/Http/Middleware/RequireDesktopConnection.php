<?php

namespace Modules\Workspaces\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireDesktopConnection
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $desktopKey = getenv('BOETHEOS_DESKTOP_KEY', true);

        abort_unless(
            $desktopKey !== false && $desktopKey !== ''
            && $request->server('BOETHEOS_DESKTOP_VERIFIED') === '1'
            && in_array($request->server('REMOTE_ADDR'), ['127.0.0.1', '::1'], true),
            403,
            'Open Boetheos to connect to the local workspace API.',
        );

        return $next($request);
    }
}
