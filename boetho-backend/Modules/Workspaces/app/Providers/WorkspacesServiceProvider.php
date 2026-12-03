<?php

namespace Modules\Workspaces\Providers;

use Nwidart\Modules\Support\ModuleServiceProvider;

class WorkspacesServiceProvider extends ModuleServiceProvider
{
    protected string $name = 'Workspaces';

    protected string $nameLower = 'workspaces';

    protected array $providers = [
        RouteServiceProvider::class,
    ];
}
