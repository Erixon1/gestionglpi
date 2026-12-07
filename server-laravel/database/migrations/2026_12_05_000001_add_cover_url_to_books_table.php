<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** URL de la portada del libro (Open Library / Google Books). */
    public function up(): void
    {
        Schema::table('books', function (Blueprint $table) {
            $table->string('cover_url', 500)->nullable()->after('synopsis');
        });
    }

    public function down(): void
    {
        Schema::table('books', function (Blueprint $table) {
            $table->dropColumn('cover_url');
        });
    }
};
