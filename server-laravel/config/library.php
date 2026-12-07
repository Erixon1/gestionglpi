<?php

/*
|--------------------------------------------------------------------------
| Plano de la biblioteca (mapa 3D / Realidad Virtual)
|--------------------------------------------------------------------------
| Unidades en metros. Origen (0,0) = esquina noroeste; x hacia el este,
| z hacia el sur. Edite este archivo para reflejar la distribución real.
|
| - floors: pisos y su altura (elevation). `height` = alto de cada piso.
| - shelves: estanterías (centro x,z), piso y géneros que contienen. Un género
|   puede ocupar varias estanterías: se llenan en orden. Los géneros no listados
|   van a estanterías sin géneros (genres = []).
| - rotation: 0 = frente mirando al sur, 90 = frente mirando al este.
| - landmarks: muebles y salas (type: desk, table, sofa, room, rug, plant).
|   `walkable` = se puede pisar (alfombras).
| - voids: huecos en la losa (atrio con vista al piso de abajo).
| - stairs: escaleras (huella x,z,w,d) con punto de subida (bottom) y llegada (top).
*/

return [
    'name'   => 'Biblioteca ReadOut',
    'width'  => 40,
    'depth'  => 26,
    'height' => 4.5,

    'floors' => [
        ['id' => 1, 'name' => 'Planta baja',  'elevation' => 0],
        ['id' => 2, 'name' => 'Segundo piso', 'elevation' => 4.5],
    ],

    'entrance' => ['x' => 20, 'z' => 26, 'width' => 3],

    'shelf' => [
        'length'    => 4,
        'depth'     => 0.5,
        'height'    => 2.2,
        'levels'    => 5,
        'per_level' => 20,
    ],

    // Proporción de huecos libres que se rellenan con libros decorativos (0 a 1)
    'decor_density' => 0.7,

    'stairs' => [
        [
            'id' => 'principal', 'from' => 1, 'to' => 2,
            'x' => 34.5, 'z' => 18, 'w' => 2.4, 'd' => 8,
            'bottom' => ['x' => 34.5, 'z' => 22.9],
            'top'    => ['x' => 34.5, 'z' => 13.1],
        ],
    ],

    'voids' => [
        ['floor' => 2, 'x' => 20, 'z' => 12.5, 'w' => 14, 'd' => 7, 'label' => 'Atrio'],
    ],

    'landmarks' => [
        // Planta baja
        ['floor' => 1, 'id' => 'desk',   'label' => 'Mostrador / Préstamos', 'type' => 'desk',  'x' => 20,   'z' => 21.5, 'w' => 6,   'd' => 1.2],
        ['floor' => 1, 'id' => 'read-1', 'label' => 'Sala de lectura',       'type' => 'table', 'x' => 7,    'z' => 19.5, 'w' => 4,   'd' => 1.6],
        ['floor' => 1, 'id' => 'read-2', 'label' => null,                    'type' => 'table', 'x' => 7,    'z' => 23,   'w' => 4,   'd' => 1.6],
        ['floor' => 1, 'id' => 'read-3', 'label' => 'Sala de lectura',       'type' => 'table', 'x' => 13,   'z' => 19.5, 'w' => 3,   'd' => 1.6],
        ['floor' => 1, 'id' => 'kids',   'label' => 'Zona infantil',         'type' => 'rug',   'x' => 28,   'z' => 21.5, 'w' => 4,   'd' => 3, 'walkable' => true],
        ['floor' => 1, 'id' => 'pcs',    'label' => 'Computadoras',          'type' => 'table', 'x' => 38.3, 'z' => 6,    'w' => 1.2, 'd' => 6],
        ['floor' => 1, 'id' => 'plant-1','label' => null,                    'type' => 'plant', 'x' => 16.5, 'z' => 24.8, 'w' => 0.6, 'd' => 0.6],
        ['floor' => 1, 'id' => 'plant-2','label' => null,                    'type' => 'plant', 'x' => 23.5, 'z' => 24.8, 'w' => 0.6, 'd' => 0.6],
        // Segundo piso
        ['floor' => 2, 'id' => 'study-1','label' => 'Sala de estudio 1',     'type' => 'room',  'x' => 30,   'z' => 23.5, 'w' => 5,   'd' => 3.5],
        ['floor' => 2, 'id' => 'study-2','label' => 'Sala de estudio 2',     'type' => 'room',  'x' => 37.5, 'z' => 24,   'w' => 4.5, 'd' => 3],
        ['floor' => 2, 'id' => 'news',   'label' => 'Hemeroteca',            'type' => 'table', 'x' => 30.5, 'z' => 10,   'w' => 3,   'd' => 1.6],
        ['floor' => 2, 'id' => 'sofa',   'label' => 'Zona de lectura',       'type' => 'sofa',  'x' => 24,   'z' => 23.5, 'w' => 3,   'd' => 1],
        ['floor' => 2, 'id' => 'plant-3','label' => null,                    'type' => 'plant', 'x' => 38.5, 'z' => 1.5,  'w' => 0.6, 'd' => 0.6],
    ],

    'shelves' => [
        // ── Planta baja ──────────────────────────────────────────────────
        ['floor' => 1, 'code' => 'A-01', 'x' => 5,  'z' => 4,    'rotation' => 0, 'zone' => 'Terror',               'genres' => ['Terror']],
        ['floor' => 1, 'code' => 'A-02', 'x' => 10, 'z' => 4,    'rotation' => 0, 'zone' => 'Suspenso',             'genres' => ['Suspenso (Thriller)']],
        ['floor' => 1, 'code' => 'A-03', 'x' => 15, 'z' => 4,    'rotation' => 0, 'zone' => 'Suspenso',             'genres' => ['Suspenso (Thriller)']],
        ['floor' => 1, 'code' => 'A-04', 'x' => 20, 'z' => 4,    'rotation' => 0, 'zone' => 'Policial',             'genres' => ['Policial']],
        ['floor' => 1, 'code' => 'A-05', 'x' => 25, 'z' => 4,    'rotation' => 0, 'zone' => 'Policial',             'genres' => ['Policial']],
        ['floor' => 1, 'code' => 'B-01', 'x' => 5,  'z' => 8.5,  'rotation' => 0, 'zone' => 'Fantasía',             'genres' => ['Fantasía']],
        ['floor' => 1, 'code' => 'B-02', 'x' => 10, 'z' => 8.5,  'rotation' => 0, 'zone' => 'Fantasía',             'genres' => ['Fantasía']],
        ['floor' => 1, 'code' => 'B-03', 'x' => 15, 'z' => 8.5,  'rotation' => 0, 'zone' => 'Ciencia Ficción',      'genres' => ['Ciencia Ficción']],
        ['floor' => 1, 'code' => 'B-04', 'x' => 20, 'z' => 8.5,  'rotation' => 0, 'zone' => 'Ciencia Ficción',      'genres' => ['Ciencia Ficción']],
        ['floor' => 1, 'code' => 'B-05', 'x' => 25, 'z' => 8.5,  'rotation' => 0, 'zone' => 'Acción y Aventuras',   'genres' => ['Acción y Aventuras']],
        ['floor' => 1, 'code' => 'C-01', 'x' => 5,  'z' => 13,   'rotation' => 0, 'zone' => 'Acción y Aventuras',   'genres' => ['Acción y Aventuras']],
        ['floor' => 1, 'code' => 'C-02', 'x' => 10, 'z' => 13,   'rotation' => 0, 'zone' => 'Novela',               'genres' => ['Novela']],
        ['floor' => 1, 'code' => 'C-03', 'x' => 15, 'z' => 13,   'rotation' => 0, 'zone' => 'Novela',               'genres' => ['Novela']],
        ['floor' => 1, 'code' => 'C-04', 'x' => 20, 'z' => 13,   'rotation' => 0, 'zone' => 'Realismo Mágico',      'genres' => ['Realismo Mágico']],
        ['floor' => 1, 'code' => 'C-05', 'x' => 25, 'z' => 13,   'rotation' => 0, 'zone' => 'Comedia',              'genres' => ['Comedia']],

        // ── Segundo piso ─────────────────────────────────────────────────
        ['floor' => 2, 'code' => 'D-01', 'x' => 5,  'z' => 4,    'rotation' => 0,  'zone' => 'Romance',              'genres' => ['Romance']],
        ['floor' => 2, 'code' => 'D-02', 'x' => 10, 'z' => 4,    'rotation' => 0,  'zone' => 'Romance',              'genres' => ['Romance']],
        ['floor' => 2, 'code' => 'D-03', 'x' => 15, 'z' => 4,    'rotation' => 0,  'zone' => 'Drama / Realismo',     'genres' => ['Drama / Realismo']],
        ['floor' => 2, 'code' => 'D-04', 'x' => 20, 'z' => 4,    'rotation' => 0,  'zone' => 'Drama / Realismo',     'genres' => ['Drama / Realismo']],
        ['floor' => 2, 'code' => 'D-05', 'x' => 25, 'z' => 4,    'rotation' => 0,  'zone' => 'Biografías',           'genres' => ['Biografías y Autoayuda']],
        ['floor' => 2, 'code' => 'D-06', 'x' => 30, 'z' => 4,    'rotation' => 0,  'zone' => 'Biografías',           'genres' => ['Biografías y Autoayuda']],
        ['floor' => 2, 'code' => 'D-07', 'x' => 35, 'z' => 4,    'rotation' => 0,  'zone' => 'Comedia',              'genres' => ['Comedia']],
        ['floor' => 2, 'code' => 'E-01', 'x' => 5,  'z' => 20.5, 'rotation' => 0,  'zone' => 'Consulta y referencia','genres' => []],
        ['floor' => 2, 'code' => 'E-02', 'x' => 10, 'z' => 20.5, 'rotation' => 0,  'zone' => 'Consulta y referencia','genres' => []],
        ['floor' => 2, 'code' => 'E-03', 'x' => 15, 'z' => 20.5, 'rotation' => 0,  'zone' => 'Colección general',    'genres' => []],
        ['floor' => 2, 'code' => 'E-04', 'x' => 20, 'z' => 20.5, 'rotation' => 0,  'zone' => 'Colección general',    'genres' => []],
        ['floor' => 2, 'code' => 'F-01', 'x' => 2.3,'z' => 10,   'rotation' => 90, 'zone' => 'Realismo Mágico',      'genres' => ['Realismo Mágico']],
        ['floor' => 2, 'code' => 'F-02', 'x' => 2.3,'z' => 14.5, 'rotation' => 90, 'zone' => 'Novela',               'genres' => ['Novela']],
    ],
];
