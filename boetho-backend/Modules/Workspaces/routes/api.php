<?php

use Illuminate\Support\Facades\Route;
use Modules\Workspaces\Http\Controllers\ManagedApplicationController;
use Modules\Workspaces\Http\Controllers\WorkspacesController;
use Modules\Workspaces\Http\Middleware\RequireDesktopConnection;

Route::middleware([RequireDesktopConnection::class, 'throttle:workspace-catalog'])->group(function (): void {
    Route::get('workspaces', [WorkspacesController::class, 'index'])->name('workspaces.index');
    Route::post('workspaces', [WorkspacesController::class, 'store'])->name('workspaces.store');
    Route::patch('workspaces/{workspaceId}', [WorkspacesController::class, 'update'])
        ->whereNumber('workspaceId')
        ->name('workspaces.update');
    Route::delete('workspaces/{workspaceId}', [WorkspacesController::class, 'destroy'])
        ->whereNumber('workspaceId')
        ->name('workspaces.destroy');

    Route::post('workspaces/{workspaceId}/applications', [ManagedApplicationController::class, 'store'])
        ->whereNumber('workspaceId')
        ->name('applications.store');
    Route::patch('applications/{applicationId}', [ManagedApplicationController::class, 'update'])
        ->whereNumber('applicationId')
        ->name('applications.update');
    Route::delete('applications/{applicationId}', [ManagedApplicationController::class, 'destroy'])
        ->whereNumber('applicationId')
        ->name('applications.destroy');
});
