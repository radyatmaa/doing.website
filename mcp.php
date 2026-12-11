<?php
/**
 * do/ing architecture — Public MCP Streamable HTTP JSON-RPC 2.0 Endpoint
 * Advertised by /.well-known/mcp/server-card.json (SEP-1649).
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept, Mcp-Session-Id');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($method === 'GET') {
    $cardFile = __DIR__ . '/.well-known/mcp/server-card.json';
    if (is_file($cardFile)) {
        readfile($cardFile);
    } else {
        echo json_encode(['name' => 'doing-architecture', 'version' => '1.0.0', 'status' => 'ok']);
    }
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(['jsonrpc' => '2.0', 'id' => null, 'error' => ['code' => -32600, 'message' => 'Method not allowed']]);
    exit;
}

$raw = file_get_contents('php://input');
$req = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($req) || empty($req['method'])) {
    http_response_code(400);
    echo json_encode(['jsonrpc' => '2.0', 'id' => null, 'error' => ['code' => -32700, 'message' => 'Invalid JSON-RPC request']]);
    exit;
}

$id = $req['id'] ?? null;
$rpcMethod = (string)$req['method'];
$params = is_array($req['params'] ?? null) ? $req['params'] : [];

function mcp_ok($id, $result): void {
    echo json_encode(['jsonrpc' => '2.0', 'id' => $id, 'result' => $result], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function mcp_err($id, int $code, string $message): void {
    echo json_encode(['jsonrpc' => '2.0', 'id' => $id, 'error' => ['code' => $code, 'message' => $message]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function mcp_services(): array {
    return [
        ['key' => 'db', 'name_id' => 'Jasa Design & Build', 'name_en' => 'Design & Build', 'url_id' => 'https://www.doing-architecture.com/layanan/jasa-design-and-build/', 'url_en' => 'https://www.doing-architecture.com/en/services/design-and-build/'],
        ['key' => 'arsitek', 'name_id' => 'Jasa Arsitek & Desain Rumah', 'name_en' => 'Architectural & House Design', 'url_id' => 'https://www.doing-architecture.com/layanan/jasa-arsitek/', 'url_en' => 'https://www.doing-architecture.com/en/services/architectural-design/'],
        ['key' => 'bangun', 'name_id' => 'Kontraktor Bangun Rumah', 'name_en' => 'House Construction Contractor', 'url_id' => 'https://www.doing-architecture.com/layanan/kontraktor-rumah/', 'url_en' => 'https://www.doing-architecture.com/en/services/house-construction/'],
        ['key' => 'renovasi', 'name_id' => 'Jasa Renovasi Rumah', 'name_en' => 'House Renovation', 'url_id' => 'https://www.doing-architecture.com/layanan/renovasi-rumah/', 'url_en' => 'https://www.doing-architecture.com/en/services/house-renovation/'],
        ['key' => 'interior', 'name_id' => 'Desain & Build Interior', 'name_en' => 'Interior Design & Build', 'url_id' => 'https://www.doing-architecture.com/layanan/desain-interior/', 'url_en' => 'https://www.doing-architecture.com/en/services/interior-design/'],
    ];
}

function mcp_portfolio(string $scope = '', string $type = ''): array {
    $items = [];
    $pfFile = __DIR__ . '/assets/data/portfolio.js';
    if (is_file($pfFile)) {
        $src = file_get_contents($pfFile);
        if (is_string($src) && preg_match('/window\.DA_PORTFOLIO\s*=\s*(\[.*\]);/s', $src, $m)) {
            $parsed = json_decode($m[1], true);
            if (is_array($parsed)) {
                $items = $parsed;
            }
        }
    }
    $out = [];
    foreach ($items as $it) {
        if (!is_array($it) || ($it['status'] ?? '') !== 'tayang') {
            continue;
        }
        if ($scope !== '' && strcasecmp((string)($it['scope'] ?? ''), $scope) !== 0) {
            continue;
        }
        if ($type !== '' && strcasecmp((string)($it['type'] ?? ''), $type) !== 0) {
            continue;
        }
        $slug = preg_replace('/[^a-z0-9_-]+/i', '', (string)($it['slug'] ?? $it['id'] ?? ''));
        $tId = is_array($it['t']['id'] ?? null) ? $it['t']['id'] : [];
        $tEn = is_array($it['t']['en'] ?? null) ? $it['t']['en'] : [];
        $out[] = [
            'id'       => (string)($it['id'] ?? ''),
            'slug'     => $slug,
            'title_id' => (string)($tId['title'] ?? ''),
            'title_en' => (string)($tEn['title'] ?? ($tId['title'] ?? '')),
            'scope'    => (string)($it['scope'] ?? ''),
            'type'     => (string)($it['type'] ?? ''),
            'location' => (string)($it['location'] ?? ''),
            'year'     => (string)($it['year'] ?? ''),
            'url_id'   => 'https://www.doing-architecture.com/proyek/kabar/?slug=' . rawurlencode($slug),
            'url_en'   => 'https://www.doing-architecture.com/en/projects/stories/?slug=' . rawurlencode($slug),
        ];
    }
    return $out;
}

switch ($rpcMethod) {
    case 'initialize':
        mcp_ok($id, [
            'protocolVersion' => '2025-03-26',
            'capabilities'    => [
                'tools'     => ['listChanged' => false],
                'resources' => ['subscribe' => false, 'listChanged' => false],
                'prompts'   => ['listChanged' => false],
            ],
            'serverInfo'      => [
                'name'    => 'doing-architecture',
                'title'   => 'do/ing architecture',
                'version' => '1.0.0',
            ],
        ]);

    case 'notifications/initialized':
        http_response_code(202);
        exit;

    case 'ping':
        mcp_ok($id, new stdClass());

    case 'tools/list':
        mcp_ok($id, [
            'tools' => [
                [
                    'name'        => 'list_services',
                    'description' => 'List Design & Build, architecture, construction, renovation, and interior services offered by do/ing architecture.',
                    'inputSchema' => ['type' => 'object', 'properties' => new stdClass()],
                ],
                [
                    'name'        => 'list_projects',
                    'description' => 'List published portfolio projects from do/ing architecture with optional scope or type filters.',
                    'inputSchema' => [
                        'type'       => 'object',
                        'properties' => [
                            'scope' => ['type' => 'string', 'description' => 'Optional scope filter: db, desain, or build'],
                            'type'  => ['type' => 'string', 'description' => 'Optional project type filter: rumah, komersial, interior, or renovasi'],
                        ],
                    ],
                ],
                [
                    'name'        => 'get_studio_info',
                    'description' => 'Return verified studio identity, service area, contact details, and links for do/ing architecture.',
                    'inputSchema' => ['type' => 'object', 'properties' => new stdClass()],
                ],
            ],
        ]);

    case 'tools/call':
        $toolName = (string)($params['name'] ?? '');
        $args = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
        if ($toolName === 'list_services') {
            $data = mcp_services();
        } elseif ($toolName === 'list_projects') {
            $data = mcp_portfolio((string)($args['scope'] ?? ''), (string)($args['type'] ?? ''));
        } elseif ($toolName === 'get_studio_info') {
            $data = [
                'name'       => 'do/ing architecture',
                'type'       => 'Architecture & Design-Build Studio',
                'location'   => 'Kebayoran Baru, Jakarta Selatan, DKI Jakarta, Indonesia',
                'areaServed' => ['Jakarta', 'Bogor', 'Depok', 'Tangerang', 'Tangerang Selatan', 'Bekasi'],
                'languages'  => ['id', 'en'],
                'email'      => 'halo@doing-architecture.com',
                'hours'      => 'Monday–Friday, 09:00–17:00 WIB',
                'links'      => [
                    'homepage' => 'https://www.doing-architecture.com/',
                    'about'    => 'https://www.doing-architecture.com/studio/',
                    'contact'  => 'https://www.doing-architecture.com/kontak/',
                    'terms'    => 'https://www.doing-architecture.com/ketentuan/',
                    'llms'     => 'https://www.doing-architecture.com/llms.txt',
                ],
            ];
        } else {
            mcp_err($id, -32601, 'Unknown tool: ' . $toolName);
        }
        mcp_ok($id, [
            'content' => [
                ['type' => 'text', 'text' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT)],
            ],
        ]);

    case 'resources/list':
        mcp_ok($id, [
            'resources' => [
                [
                    'uri'         => 'https://www.doing-architecture.com/llms.txt',
                    'name'        => 'llms.txt',
                    'description' => 'Concise Markdown index of do/ing architecture',
                    'mimeType'    => 'text/markdown',
                ],
                [
                    'uri'         => 'https://www.doing-architecture.com/llms-full.txt',
                    'name'        => 'llms-full.txt',
                    'description' => 'Complete Markdown profile of do/ing architecture',
                    'mimeType'    => 'text/markdown',
                ],
            ],
        ]);

    case 'resources/read':
        $uri = (string)($params['uri'] ?? '');
        $map = [
            'https://www.doing-architecture.com/llms.txt'      => __DIR__ . '/llms.txt',
            'https://www.doing-architecture.com/llms-full.txt' => __DIR__ . '/llms-full.txt',
        ];
        if (!isset($map[$uri]) || !is_file($map[$uri])) {
            mcp_err($id, -32602, 'Resource not found');
        }
        mcp_ok($id, [
            'contents' => [
                ['uri' => $uri, 'mimeType' => 'text/markdown', 'text' => (string)file_get_contents($map[$uri])],
            ],
        ]);

    default:
        mcp_err($id, -32601, 'Method not found: ' . $rpcMethod);
}
