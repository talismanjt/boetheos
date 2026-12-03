<?php

use Illuminate\Support\Facades\Route;
use Modules\Workspaces\Http\Controllers\ManagedApplicationController;
use Modules\Workspaces\Http\Controllers\WorkspacesController;

Route::middleware(['auth:sanctum', 'throttle:120,1'])->group(function (): void {
    Route::get('workspaces', [WorkspacesController::class, 'index'])->name('workspaces.index');
    Route::post('workspaces', [WorkspacesController::class, 'store'])->name('workspaces.store');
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
