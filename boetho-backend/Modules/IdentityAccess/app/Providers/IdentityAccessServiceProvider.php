<?php

namespace Modules\IdentityAccess\Providers;

use Nwidart\Modules\Support\ModuleServiceProvider;

class IdentityAccessServiceProvider extends ModuleServiceProvider
{
    protected string $name = 'IdentityAccess';

    protected string $nameLower = 'identityaccess';

    protected array $providers = [
        RouteServiceProvider::class,
    ];
}
