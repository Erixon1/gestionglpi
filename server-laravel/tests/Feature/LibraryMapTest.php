<?php

use App\Models\Book;
use App\Models\Genre;
use App\Models\Publisher;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    $this->seed(RolesAndPermissionsSeeder::class);
    Http::fake(['*' => Http::response(['session_token' => 'fake', 'id' => 1], 200)]);

    $this->bibliotecario = User::factory()->create([
        'role_id' => Role::where('slug', 'bibliotecario')->first()->id,
    ]);
    $this->lector = User::factory()->create([
        'role_id' => Role::where('slug', 'lector')->first()->id,
    ]);

    $publisher = Publisher::factory()->create();
    $this->fantasy = Book::create([
        'title' => 'Libro Fantasía', 'author' => 'Autor', 'isbn' => '9780000000001', 'edition' => '1ra',
        'genre_id' => Genre::factory()->create(['name' => 'Fantasía'])->id, 'publisher_id' => $publisher->id,
    ]);
    $this->other = Book::create([
        'title' => 'Libro Raro', 'author' => 'Autor', 'isbn' => '9780000000002', 'edition' => '1ra',
        'genre_id' => Genre::factory()->create(['name' => 'Poesía'])->id, 'publisher_id' => $publisher->id,
    ]);
});

it('devuelve el plano y ubica los libros por género', function () {
    $res = $this->actingAs($this->lector)->getJson('/api/library/map')->assertOk();

    $books = collect($res->json('books'))->keyBy('id');
    expect($res->json('layout.shelves'))->not->toBeEmpty();
    expect($books[$this->fantasy->id]['shelf_code'])->toBe('B-01');
    expect($books[$this->fantasy->id]['estimated'])->toBeTrue();
    // Género sin estantería asignada -> estantería "General"
    expect($books[$this->other->id]['shelf_code'])->toBe('E-01');
});

it('permite al bibliotecario fijar la ubicación real', function () {
    $this->actingAs($this->bibliotecario)
        ->putJson("/api/books/{$this->other->id}/location", ['shelf_code' => 'C-04', 'shelf_level' => 2, 'shelf_position' => 7])
        ->assertOk();

    $book = collect($this->getJson('/api/library/map')->json('books'))->firstWhere('id', $this->other->id);
    expect($book['shelf_code'])->toBe('C-04')
        ->and($book['shelf_level'])->toBe(2)
        ->and($book['estimated'])->toBeFalse();
});

it('rechaza estanterías inexistentes y a los lectores', function () {
    $this->actingAs($this->bibliotecario)
        ->putJson("/api/books/{$this->other->id}/location", ['shelf_code' => 'Z-99'])
        ->assertStatus(422);

    $this->actingAs($this->lector)
        ->putJson("/api/books/{$this->other->id}/location", ['shelf_code' => 'A-01'])
        ->assertForbidden();
});

it('cuando las estanterías del género se llenan, continúa en las generales', function () {
    $genre = Genre::factory()->create(['name' => 'Terror']);
    $publisher = Publisher::factory()->create();
    for ($i = 0; $i < 101; $i++) {
        Book::create([
            'title' => "Terror {$i}", 'author' => 'Autor', 'isbn' => '978' . str_pad((string) (1000000 + $i), 10, '0', STR_PAD_LEFT),
            'edition' => '1ra', 'genre_id' => $genre->id, 'publisher_id' => $publisher->id,
        ]);
    }

    $codes = collect($this->actingAs($this->lector)->getJson('/api/library/map')->json('books'))
        ->where('genre', 'Terror')->countBy('shelf_code');

    expect($codes['A-01'])->toBe(100)->and($codes['E-01'])->toBe(1); // desborde -> estantería general
});
