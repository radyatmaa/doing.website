<?php
/**
 * do/ing architecture — Markdown Content Negotiation Endpoint (Accept: text/markdown)
 * Dipanggil secara internal oleh .htaccess ketika agen meminta Accept: text/markdown.
 */
declare(strict_types=1);

header('Content-Type: text/markdown; charset=utf-8');
header('Vary: Accept');
header('Cache-Control: no-cache, must-revalidate');
header('X-LiteSpeed-Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('Link: </llms.txt>; rel="describedby"; type="text/markdown", </.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json", </>; rel="canonical"; type="text/html"', false);

$rawPath = trim((string)($_GET['p'] ?? ''), '/');
$rawPath = preg_replace('/[^a-zA-Z0-9\/_-]/', '', $rawPath) ?? '';
$rawPath = trim((string)preg_replace('#/+#', '/', $rawPath), '/');

// Homepage ID (/) atau EN (/en) → sajikan ringkasan Markdown yang kaya & hemat token
if ($rawPath === '' || $rawPath === 'index.html' || $rawPath === 'en' || $rawPath === 'en/index.html') {
    $isEn = strpos($rawPath, 'en') === 0;
    if (!$isEn && is_file(__DIR__ . '/llms.txt')) {
        readfile(__DIR__ . '/llms.txt');
        exit;
    }
    echo "# do/ing architecture\n\n";
    echo "> Design & Build architecture and construction studio in South Jakarta, Indonesia. One team handles architectural design, interior design, open BOQ/RAB cost planning, PBG building permits, and construction through key handover across Jabodetabek.\n\n";
    echo "## Services\n";
    echo "- [Design & Build](https://www.doing-architecture.com/en/services/design-and-build/)\n";
    echo "- [Architectural & House Design](https://www.doing-architecture.com/en/services/architectural-design/)\n";
    echo "- [House Construction Contractor](https://www.doing-architecture.com/en/services/house-construction/)\n";
    echo "- [House Renovation](https://www.doing-architecture.com/en/services/house-renovation/)\n";
    echo "- [Interior Design & Build](https://www.doing-architecture.com/en/services/interior-design/)\n\n";
    echo "## Key Pages\n";
    echo "- [Projects](https://www.doing-architecture.com/en/projects/)\n";
    echo "- [Process](https://www.doing-architecture.com/en/process/)\n";
    echo "- [About / Studio](https://www.doing-architecture.com/en/studio/)\n";
    echo "- [Company Profile](https://www.doing-architecture.com/en/company-profile/)\n";
    echo "- [Journal](https://www.doing-architecture.com/en/journal/)\n";
    echo "- [Contact](https://www.doing-architecture.com/en/contact/)\n";
    echo "- [Terms & Privacy](https://www.doing-architecture.com/en/terms/)\n\n";
    echo "## Agent Resources\n";
    echo "- [llms.txt](https://www.doing-architecture.com/llms.txt)\n";
    echo "- [llms-full.txt](https://www.doing-architecture.com/llms-full.txt)\n";
    echo "- [MCP Server Card](https://www.doing-architecture.com/.well-known/mcp/server-card.json)\n";
    exit;
}

// Tolak akses ke folder privat
if (preg_match('#^(portal|form|klien|_build|_templates)(\/|$)#i', $rawPath)) {
    http_response_code(404);
    echo "# 404 Not Found\n";
    exit;
}

// Konversi HTML halaman publik (<main>) ke Markdown ringkas
$candidate = __DIR__ . '/' . $rawPath . '/index.html';
$realBase = realpath(__DIR__);
$realFile = is_file($candidate) ? realpath($candidate) : false;
if (!$realFile || !$realBase || strpos($realFile, $realBase . DIRECTORY_SEPARATOR) !== 0) {
    http_response_code(404);
    echo "# 404 Not Found\n";
    exit;
}

$html = (string)file_get_contents($realFile);
$title = 'do/ing architecture';
if (preg_match('/<title[^>]*>(.*?)<\/title>/is', $html, $mt)) {
    $title = trim(html_entity_decode(strip_tags($mt[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}
$mainHtml = $html;
if (preg_match('/<main\b[^>]*>(.*?)<\/main>/is', $html, $mm)) {
    $mainHtml = $mm[1];
}
$mainHtml = preg_replace('/<(script|style|noscript|svg)\b[^>]*>.*?<\/\1>/is', '', $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<h1\b[^>]*>(.*?)<\/h1>/is', "\n# $1\n\n", $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<h2\b[^>]*>(.*?)<\/h2>/is', "\n## $1\n\n", $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<h3\b[^>]*>(.*?)<\/h3>/is', "\n### $1\n\n", $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<li\b[^>]*>(.*?)<\/li>/is', "- $1\n", $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/is', '[$2]($1)', $mainHtml) ?? $mainHtml;
$mainHtml = preg_replace('/<(p|div|section|article|tr|br)\b[^>]*>/i', "\n", $mainHtml) ?? $mainHtml;
$text = html_entity_decode(strip_tags($mainHtml), ENT_QUOTES | ENT_HTML5, 'UTF-8');
$lines = array_map(static fn(string $l): string => trim((string)preg_replace('/[ \t]+/', ' ', $l)), explode("\n", $text));
$md = trim((string)preg_replace("/\n{3,}/", "\n\n", implode("\n", $lines)));

echo "<!-- Source: https://www.doing-architecture.com/{$rawPath}/ -->\n";
echo "<!-- Title: {$title} -->\n\n";
echo $md . "\n";
