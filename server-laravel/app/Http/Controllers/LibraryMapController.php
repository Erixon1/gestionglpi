<?php

namespace App\Http\Controllers;

use App\Models\Book;
use App\Services\LibraryMapService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class LibraryMapController extends Controller
{
    public function __construct(protected LibraryMapService $service) {}

    /** Plano + libros ubicados (para el mapa 3D / VR). */
    public function index(): JsonResponse
    {
        return response()->json($this->service->map());
    }

    /** Asigna la ubicación física de un libro. */
    public function updateLocation(Request $request, int $id): JsonResponse
    {
        $layout = $this->service->layout();
        $codes  = collect($layout['shelves'])->pluck('code')->all();

        $validator = Validator::make($request->all(), [
            'shelf_code'     => ['nullable', 'string', 'in:' . implode(',', $codes)],
            'shelf_level'    => ['nullable', 'integer', 'min:1', 'max:' . $layout['shelf']['levels']],
            'shelf_position' => ['nullable', 'integer', 'min:1', 'max:' . $layout['shelf']['per_level']],
        ]);
        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        $book = Book::find($id);
        if (!$book) {
            return response()->json(['message' => 'Libro no encontrado.'], 404);
        }

        $book->fill($request->only(['shelf_code', 'shelf_level', 'shelf_position']))->save();

        return response()->json($book->only(['id', 'title', 'shelf_code', 'shelf_level', 'shelf_position']));
    }
}
