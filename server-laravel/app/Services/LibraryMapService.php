<?php

namespace App\Services;

use App\Models\Book;
use App\Models\Scan;
use Illuminate\Support\Collection;

/**
 * Construye el mapa de la biblioteca (plano + ubicación de cada libro).
 * Si un libro no tiene ubicación registrada, se le asigna una estimada
 * según su género (estimated = true), para que siempre aparezca en el mapa.
 */
class LibraryMapService
{
    /** Orden de llenado de niveles: primero los más cómodos (altura de los ojos). */
    private const LEVEL_ORDER = [3, 2, 4, 1, 5];

    public function layout(): array
    {
        return config('library');
    }

    public function map(): array
    {
        $layout = $this->layout();
        $books  = Book::with('genre:id,name')
            ->orderBy('id')
            ->get(['id', 'title', 'author', 'isbn', 'status', 'genre', 'genre_id', 'cover_url', 'shelf_code', 'shelf_level', 'shelf_position']);

        // Portada: la del libro o, si no tiene, la última capturada por el escáner.
        $scanCovers = Scan::whereNotNull('cover_url')->orderBy('id')->pluck('cover_url', 'book_id');

        $placed = $this->placeBooks($books, $layout)->map(function ($b) use ($books, $scanCovers) {
            $b['cover_url'] = $books->firstWhere('id', $b['id'])?->cover_url ?: ($scanCovers[$b['id']] ?? null);
            return $b;
        });

        return [
            'layout' => $layout,
            'books'  => $placed->values(),
        ];
    }

    public function placeBooks(Collection $books, array $layout): Collection
    {
        $shelves   = collect($layout['shelves']);
        $levels    = (int) $layout['shelf']['levels'];
        $perLevel  = (int) $layout['shelf']['per_level'];
        $validCode = $shelves->pluck('code')->flip();

        // Orden de niveles válido para este plano
        $order = array_values(array_filter(self::LEVEL_ORDER, fn ($l) => $l <= $levels));
        for ($l = count(self::LEVEL_ORDER) + 1; $l <= $levels; $l++) {
            $order[] = $l;
        }
        $slotsPerShelf = count($order) * $perLevel;

        // Género -> estanterías (en el orden del plano); géneros sin estantería -> estanterías libres.
        $genreShelves = [];
        foreach ($shelves as $s) {
            foreach ($s['genres'] ?? [] as $g) {
                $genreShelves[mb_strtolower($g)][] = $s['code'];
            }
        }
        $free = $shelves->filter(fn ($s) => empty($s['genres']))->pluck('code')->values();
        if ($free->isEmpty()) {
            $free = collect([$shelves->last()['code']]);
        }
        $freeIdx = 0;

        // Huecos ya ocupados por ubicaciones reales
        $occupied = [];
        foreach ($books as $b) {
            if ($this->hasRealLocation($b, $validCode)) {
                $occupied[$b->shelf_code][$b->shelf_level . ':' . $b->shelf_position] = true;
            }
        }
        $cursor = []; // por género: índice global de hueco

        return $books->map(function (Book $b) use (&$genreShelves, &$freeIdx, &$occupied, &$cursor, $free, $validCode, $order, $perLevel, $slotsPerShelf) {
            // La tabla tiene columna "genre" (texto legado) y relación genre(): se prioriza la relación.
            $rel       = $b->relationLoaded('genre') ? $b->getRelation('genre') : null;
            $genreName = $rel?->name ?: ($b->getAttributes()['genre'] ?? null) ?: 'Sin género';

            $base = [
                'id'     => $b->id,
                'title'  => $b->title,
                'author' => $b->author,
                'isbn'   => $b->isbn,
                'status' => $b->status ?? 'Disponible',
                'genre'  => $genreName,
            ];

            if ($this->hasRealLocation($b, $validCode)) {
                return $base + [
                    'shelf_code'     => $b->shelf_code,
                    'shelf_level'    => (int) $b->shelf_level,
                    'shelf_position' => (int) $b->shelf_position,
                    'estimated'      => false,
                ];
            }

            $key = mb_strtolower($genreName);
            if (!isset($genreShelves[$key])) {
                $genreShelves[$key] = [$free[$freeIdx % $free->count()]];
                $freeIdx++;
            }
            // Si las estanterías del género se llenan, se continúa en las estanterías generales
            $codes = array_values(array_unique(array_merge($genreShelves[$key], $free->all())));
            $total = count($codes) * $slotsPerShelf;
            $cursor[$key] = $cursor[$key] ?? 0;

            // Siguiente hueco libre recorriendo las estanterías del género en orden
            $code = $codes[0]; $level = $order[0]; $pos = 1;
            for ($i = 0; $i < $total; $i++) {
                $n     = ($cursor[$key] + $i) % $total;
                $code  = $codes[intdiv($n, $slotsPerShelf)];
                $inner = $n % $slotsPerShelf;
                $level = $order[intdiv($inner, $perLevel)];
                $pos   = ($inner % $perLevel) + 1;
                if (empty($occupied[$code]["$level:$pos"])) {
                    $cursor[$key] = $n + 1;
                    break;
                }
            }
            $occupied[$code]["$level:$pos"] = true;

            return $base + [
                'shelf_code'     => $code,
                'shelf_level'    => $level,
                'shelf_position' => $pos,
                'estimated'      => true,
            ];
        });
    }

    private function hasRealLocation(Book $b, $validCode): bool
    {
        return $b->shelf_code && isset($validCode[$b->shelf_code]) && $b->shelf_level && $b->shelf_position;
    }
}
