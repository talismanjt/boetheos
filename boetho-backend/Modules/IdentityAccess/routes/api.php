<?php

use Illuminate\Support\Facades\Route;
use Modules\IdentityAccess\Http\Controllers\IdentityAccessController;

Route::prefix('auth')->name('auth.')->group(function (): void {
    Route::middleware('throttle:12,1')->group(function (): void {
        Route::post('register', [IdentityAccessController::class, 'register'])->name('register');
        Route::post('login', [IdentityAccessController::class, 'login'])->name('login');
    });

    Route::middleware(['auth:sanctum', 'throttle:120,1'])->group(function (): void {
        Route::get('me', [IdentityAccessController::class, 'me'])->name('me');
        Route::post('logout', [IdentityAccessController::class, 'logout'])->name('logout');
    });
});
