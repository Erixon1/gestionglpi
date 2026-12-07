<?php

namespace App\Console\Commands;

use App\Models\Book;
use App\Models\Genre;
use App\Models\Publisher;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Carga libros reales desde Open Library para poblar el catálogo (y la Biblioteca 3D).
 * Usa los géneros existentes (no crea géneros nuevos, que requieren glpi_id).
 *
 *   php artisan library:import-books --per-genre=40
 */
class ImportLibraryBooks extends Command
{
    protected $signature = 'library:import-books
        {--per-genre=40 : Libros a importar por género}
        {--dry-run : Muestra lo que se importaría sin guardar}';

    protected $description = 'Importa libros reales (con portada) desde Open Library para cada género';

    /** Género local => temas de Open Library */
    private const SUBJECTS = [
        'Terror'                 => ['horror'],
        'Acción y Aventuras'     => ['adventure'],
        'Fantasía'               => ['fantasy'],
        'Ciencia Ficción'        => ['science_fiction'],
        'Policial'               => ['detective_and_mystery_stories'],
        'Suspenso (Thriller)'    => ['thrillers', 'suspense'],
        'Romance'                => ['romance'],
        'Drama / Realismo'       => ['realistic_fiction', 'domestic_fiction'],
        'Biografías y Autoayuda' => ['biography', 'self-help'],
        'Comedia'                => ['humorous_fiction', 'humor'],
        'Realismo Mágico'        => ['magic_realism'],
        'Novela'                 => ['classic_literature', 'novel'],
    ];

    public function handle(): int
    {
        $perGenre = max(1, (int) $this->option('per-genre'));
        $dry      = (bool) $this->option('dry-run');
        $existing = Book::pluck('isbn')->flip();
        $titles   = Book::pluck('title')->map(fn ($t) => Str::lower($t))->flip();
        $fallbackPublisher = null;
        $total = 0;

        foreach (self::SUBJECTS as $genreName => $subjects) {
            $genre = Genre::whereRaw("REPLACE(name, ' ', '') = ?", [str_replace(' ', '', $genreName)])->first();
            if (!$genre) {
                $this->warn("Género \"{$genreName}\" no existe, se omite.");
                continue;
            }

            $added = 0;
            foreach ($subjects as $subject) {
                if ($added >= $perGenre) break;
                $docs = $this->fetch($subject, $perGenre * 3);
                foreach ($docs as $doc) {
                    if ($added >= $perGenre) break;
                    $isbn = collect($doc['isbn'] ?? [])->first(fn ($i) => preg_match('/^978\d{10}$/', $i));
                    $title = trim($doc['title'] ?? '');
                    if (!$isbn || !$title || empty($doc['cover_i']) || isset($existing[$isbn]) || isset($titles[Str::lower($title)])) {
                        continue;
                    }

                    $publisherName = Str::limit(trim($doc['publisher'][0] ?? ''), 95, '');
                    if ($dry) {
                        $this->line("  [{$genreName}] {$title} — " . ($doc['author_name'][0] ?? '?') . " ({$isbn})");
                    } else {
                        $publisher = $publisherName
                            ? Publisher::firstOrCreate(['name' => $publisherName], ['glpi_id' => null])
                            : ($fallbackPublisher ??= Publisher::firstOrCreate(['name' => 'Otras editoriales'], ['glpi_id' => null]));

                        Book::create([
                            'title'        => Str::limit($title, 250, ''),
                            'author'       => Str::limit($doc['author_name'][0] ?? 'Autor desconocido', 250, ''),
                            'isbn'         => $isbn,
                            'edition'      => isset($doc['first_publish_year']) ? (string) $doc['first_publish_year'] : '1ra',
                            'genre'        => $genreName,
                            'genre_id'     => $genre->id,
                            'publisher'    => $publisher->name,
                            'publisher_id' => $publisher->id,
                            'status'       => 'Disponible',
                            'cover_url'    => "https://covers.openlibrary.org/b/id/{$doc['cover_i']}-M.jpg",
                        ]);
                    }
                    $existing[$isbn] = true;
                    $titles[Str::lower($title)] = true;
                    $added++;
                }
            }
            $total += $added;
            $this->info(sprintf('%-24s +%d', $genreName, $added));
        }

        $this->newLine();
        $this->info(($dry ? 'Se importarían ' : 'Importados ') . "{$total} libros.");
        return self::SUCCESS;
    }

    private function fetch(string $subject, int $limit): array
    {
        try {
            $res = Http::timeout(30)->retry(2, 1000)->get('https://openlibrary.org/search.json', [
                'subject' => $subject,
                'limit'   => min(100, $limit),
                'fields'  => 'title,author_name,isbn,cover_i,first_publish_year,publisher',
            ]);
            return $res->successful() ? ($res->json('docs') ?? []) : [];
        } catch (\Throwable $e) {
            $this->warn("No se pudo consultar Open Library ({$subject}): {$e->getMessage()}");
            return [];
        }
    }
}
