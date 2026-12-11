<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table): void {
            $table->dropForeign(['user_id']);
            $table->foreignId('user_id')->nullable()->change();
        });

        Schema::create('workspace_catalog_lock', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->unsignedBigInteger('revision')->default(0);
        });

        DB::table('workspace_catalog_lock')->insert(['id' => 1]);
    }

    public function down(): void
    {
        // Keep account-free rows and legacy owner references intact on rollback.
        Schema::dropIfExists('workspace_catalog_lock');
    }
};
