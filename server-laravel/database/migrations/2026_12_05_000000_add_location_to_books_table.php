<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Ubicación física del libro dentro de la biblioteca (mapa 3D / VR).
     */
    public function up(): void
    {
        Schema::table('books', function (Blueprint $table) {
            $table->string('shelf_code', 20)->nullable()->after('status');          // Ej: A-03
            $table->unsignedTinyInteger('shelf_level')->nullable()->after('shelf_code');     // Nivel (1 = abajo)
            $table->unsignedSmallInteger('shelf_position')->nullable()->after('shelf_level'); // Posición en el nivel
        });
    }

    public function down(): void
    {
        Schema::table('books', function (Blueprint $table) {
            $table->dropColumn(['shelf_code', 'shelf_level', 'shelf_position']);
        });
    }
};
