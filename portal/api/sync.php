<?php
/**
 * do/ing architecture — CMS CRUD, Optimistic Locking, Safe JS Export & PHP Static Site Generator (SSG)
 * Mengelola portofolio, jurnal, dan tim studio di SQLite, lalu membangun ulang assets/data/*.js,
 * halaman statis /proyek/<slug>/ & /jurnal/<slug>/ (ID + EN), sitemap.xml, dan llms.txt.
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function da_ssg_esc(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function da_ssg_rel_srcset(string $srcset, string $relPrefix): string {
    $parts = array_filter(array_map('trim', explode(',', $srcset)));
    $out = [];
    foreach ($parts as $part) {
        $tokens = preg_split('/\s+/', $part, 2);
        if (!$tokens || empty($tokens[0]) || !da_safe_img_url($tokens[0])) {
            continue;
        }
        $u = da_ssg_rel_src($tokens[0], $relPrefix);
        $out[] = isset($tokens[1]) && $tokens[1] !== '' ? ($u . ' ' . $tokens[1]) : $u;
    }
    return implode(', ', $out);
}

function da_ssg_rel_src(string $src, string $relPrefix): string {
    if ($src === '') {
        return '';
    }
    if (preg_match('#^https?://#i', $src) || str_starts_with($src, 'data:image/')) {
        return $src;
    }
    if (str_starts_with($src, '/')) {
        return $relPrefix . ltrim($src, '/');
    }
    return $src;
}

function da_ssg_og_image(array $item, string $siteRoot): string {
    $og = trim((string)($item['ogImage'] ?? ''));
    if ($og !== '' && !str_starts_with($og, 'data:') && da_safe_img_url($og)) {
        return str_starts_with($og, 'http') ? $og : DA_SITE_URL . '/' . ltrim($og, '/');
    }
    $cov = trim((string)($item['cover'] ?? ''));
    if ($cov !== '' && !str_starts_with($cov, 'data:') && da_safe_img_url($cov)) {
        if (str_ends_with(strtolower($cov), '.webp') && str_starts_with($cov, '/')) {
            $jpgRel = substr($cov, 0, -5) . '.jpg';
            if (is_file($siteRoot . $jpgRel)) {
                return DA_SITE_URL . $jpgRel;
            }
        }
        return str_starts_with($cov, 'http') ? $cov : DA_SITE_URL . '/' . ltrim($cov, '/');
    }
    return DA_SITE_URL . '/assets/img/og-default.png';
}

function da_ssg_render_runs(array $runs): string {
    $html = '';
    foreach ($runs as $r) {
        if (!is_array($r) || !isset($r['x']) || !is_string($r['x'])) {
            continue;
        }
        $parts = explode("\n", $r['x']);
        $chunk = '';
        foreach ($parts as $idx => $part) {
            if ($idx > 0) {
                $chunk .= '<br>';
            }
            if ($part === '') {
                continue;
            }
            $node = da_ssg_esc($part);
            if (!empty($r['i'])) {
                $node = '<em>' . $node . '</em>';
            }
            if (!empty($r['b'])) {
                $node = '<strong>' . $node . '</strong>';
            }
            $href = isset($r['a']) && is_string($r['a']) ? trim($r['a']) : '';
            if ($href !== '' && da_safe_url($href)) {
                $node = '<a href="' . da_ssg_esc($href) . '" rel="noopener noreferrer" target="_blank">' . $node . '</a>';
            }
            $chunk .= $node;
        }
        $html .= $chunk;
    }
    return $html;
}

function da_ssg_render_blocks(array $blocks, string $relPrefix, string $siteRoot): array {
    $html = '';
    $wordCount = 0;

    foreach ($blocks as $b) {
        if (!is_array($b)) {
            continue;
        }
        $k = (string)($b['k'] ?? '');
        if ($k === 'p') {
            $inner = da_ssg_render_runs(is_array($b['runs'] ?? null) ? $b['runs'] : []);
            $plain = trim(strip_tags($inner));
            if ($plain !== '') {
                $html .= "        <p>{$inner}</p>\n";
                $wordCount += count(preg_split('/\s+/u', $plain, -1, PREG_SPLIT_NO_EMPTY) ?: []);
            }
        } elseif ($k === 'h') {
            $txt = trim((string)($b['text'] ?? ''));
            if ($txt !== '') {
                $html .= '        <h2>' . da_ssg_esc($txt) . "</h2>\n";
                $wordCount += count(preg_split('/\s+/u', $txt, -1, PREG_SPLIT_NO_EMPTY) ?: []);
            }
        } elseif ($k === 'q') {
            $txt = trim((string)($b['text'] ?? ''));
            if ($txt !== '') {
                $html .= '        <blockquote class="pullquote">' . da_ssg_esc($txt) . "</blockquote>\n";
                $wordCount += count(preg_split('/\s+/u', $txt, -1, PREG_SPLIT_NO_EMPTY) ?: []);
            }
        } elseif ($k === 'ul') {
            $items = array_values(array_filter(
                is_array($b['items'] ?? null) ? $b['items'] : [],
                static fn($x) => is_string($x) && trim($x) !== ''
            ));
            if (!empty($items)) {
                $html .= "        <ul>\n";
                foreach ($items as $li) {
                    $t = trim($li);
                    $html .= '          <li>' . da_ssg_esc($t) . "</li>\n";
                    $wordCount += count(preg_split('/\s+/u', $t, -1, PREG_SPLIT_NO_EMPTY) ?: []);
                }
                $html .= "        </ul>\n";
            }
        } elseif ($k === 'img') {
            $src = trim((string)($b['src'] ?? ''));
            if ($src !== '' && da_safe_img_url($src)) {
                $cap = trim((string)($b['cap'] ?? ''));
                $alt = trim((string)($b['alt'] ?? '')) ?: $cap;
                $resume = trim((string)($b['resume'] ?? '')) ?: $cap ?: $alt;
                $relSrc = da_ssg_rel_src($src, $relPrefix);
                $srcsetAttr = '';
                if (!empty($b['srcset']) && is_string($b['srcset'])) {
                    $relSet = da_ssg_rel_srcset($b['srcset'], $relPrefix);
                    if ($relSet !== '') {
                        $srcsetAttr = ' srcset="' . da_ssg_esc($relSet) . '" sizes="(max-width:860px) 100vw, 820px"';
                    }
                }
                $html .= "        <figure class=\"story__figure\">\n";
                $html .= '          <img src="' . da_ssg_esc($relSrc) . '"' . $srcsetAttr
                       . ' alt="' . da_ssg_esc($alt) . '" loading="lazy" decoding="async"'
                       . ' data-lightbox="1" data-lb-group="story"'
                       . ($resume !== '' ? ' data-lb-resume="' . da_ssg_esc($resume) . '"' : '')
                       . ">\n";
                if ($cap !== '') {
                    $html .= '          <figcaption>' . da_ssg_esc($cap) . "</figcaption>\n";
                }
                $html .= "        </figure>\n";
            }
        }
    }

    return [$html, $wordCount];
}

function da_ssg_fmt_date(string $iso, string $lang): string {
    if ($iso === '') {
        return '';
    }
    $ts = strtotime($iso);
    if ($ts === false) {
        return substr($iso, 0, 10);
    }
    $m = (int)gmdate('n', $ts);
    $d = (int)gmdate('j', $ts);
    $y = gmdate('Y', $ts);
    $monthsId = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    $monthsEn = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    $mName = $lang === 'en' ? ($monthsEn[$m] ?? '') : ($monthsId[$m] ?? '');
    return "{$d} {$mName} {$y}";
}

function da_ssg_build_page(string $kind, array $item, string $lang, string $siteRoot, ?string $tplContent): string {
    $L = $lang === 'id';
    $slug = (string)$item['slug'];
    $path = ($kind === 'portofolio' ? ($L ? 'proyek/' : 'en/projects/') : ($L ? 'jurnal/' : 'en/journal/')) . $slug . '/';
    $idPath = ($kind === 'portofolio' ? 'proyek/' : 'jurnal/') . $slug . '/';
    $enPath = ($kind === 'portofolio' ? 'en/projects/' : 'en/journal/') . $slug . '/';
    $depth = substr_count($path, '/');
    $rel = str_repeat('../', $depth);

    $tId = is_array($item['t']['id'] ?? null) ? $item['t']['id'] : [];
    $tEn = is_array($item['t']['en'] ?? null) ? $item['t']['en'] : [];
    $useEn = !$L && trim((string)($tEn['title'] ?? '')) !== '';
    $view = $useEn ? $tEn : $tId;
    $fbId = !$L && !$useEn;

    $titleText = trim((string)($view['title'] ?? '')) ?: $slug;
    $subText = trim((string)($view['sub'] ?? ''));
    $seoTitle = trim((string)($view['seoTitle'] ?? ''));
    $seoDesc = trim((string)($view['seoDesc'] ?? ''));
    $seoKw = trim((string)($view['seoKeywords'] ?? $item['seoKeywords'] ?? ''));
    $descText = $seoDesc !== '' ? $seoDesc : (trim((string)($view['summary'] ?? '')) ?: $subText ?: ($titleText . ' — do/ing architecture.'));
    if (mb_strlen($descText, 'UTF-8') > 160) {
        $descText = mb_substr($descText, 0, 157, 'UTF-8') . '…';
    }
    $pageTitle = $seoTitle !== '' ? $seoTitle : ($titleText . ' — do/ing architecture');

    $blocks = is_array($view['blocks'] ?? null) ? $view['blocks'] : [];
    [$bodyBlocksHtml, $wordCount] = da_ssg_render_blocks($blocks, $rel, $siteRoot);
    $readMin = max(1, (int)round($wordCount / 200));
    $dateIso = (string)($item['publishedAt'] ?? $item['updated'] ?? da_now());
    $dateDisp = da_ssg_fmt_date($dateIso, $lang);

    $types = [
        'id' => ['rumah' => 'Rumah', 'komersial' => 'Komersial', 'renovasi' => 'Renovasi', 'interior' => 'Interior'],
        'en' => ['rumah' => 'House', 'komersial' => 'Commercial', 'renovasi' => 'Renovation', 'interior' => 'Interior'],
    ];
    $scopes = [
        'id' => ['db' => 'Design & Build', 'desain' => 'Desain', 'build' => 'Build'],
        'en' => ['db' => 'Design & Build', 'desain' => 'Design', 'build' => 'Build'],
    ];
    $cats = [
        'id' => ['panduan' => 'Panduan', 'lapangan' => 'Catatan lapangan', 'riset' => 'Riset'],
        'en' => ['panduan' => 'Guide', 'lapangan' => 'Site notes', 'riset' => 'Research'],
    ];

    $eyebrow = $kind === 'portofolio'
        ? implode(' · ', array_filter([$types[$lang][$item['type'] ?? ''] ?? '', (string)($item['location'] ?? '')]))
        : ($cats[$lang][$item['category'] ?? ''] ?? ($L ? 'Jurnal' : 'Journal'));

    $homeHref = $rel . ($L ? '' : 'en/');
    $secHref = $rel . ($kind === 'portofolio' ? ($L ? 'proyek/' : 'en/projects/') : ($L ? 'jurnal/' : 'en/journal/'));
    $secName = $kind === 'portofolio' ? ($L ? 'Proyek' : 'Projects') : ($L ? 'Jurnal' : 'Journal');
    $homeName = $L ? 'Beranda' : 'Home';
    $contactHref = $rel . ($L ? 'kontak/' : 'en/contact/');
    $backHref = $kind === 'portofolio' ? ($rel . ($L ? 'proyek/' : 'en/projects/')) : $secHref;
    $backLabel = $kind === 'portofolio' ? ($L ? '← Semua proyek' : '← All projects') : ($L ? '← Semua artikel' : '← All articles');

    $coverHtml = '';
    $coverSrc = trim((string)($item['cover'] ?? ''));
    if ($coverSrc !== '' && da_safe_img_url($coverSrc)) {
        $coverRel = da_ssg_rel_src($coverSrc, $rel);
        $coverResume = trim((string)($item['coverResume'] ?? '')) ?: $subText ?: $descText;
        $srcset = '';
        if (!empty($item['srcset']) && is_string($item['srcset'])) {
            $relSet = da_ssg_rel_srcset($item['srcset'], $rel);
            if ($relSet !== '') {
                $srcset = ' srcset="' . da_ssg_esc($relSet) . '" sizes="(max-width:860px) 100vw, 1000px"';
            }
        }
        $coverHtml = "      <figure class=\"story__cover\">\n"
                   . '        <img src="' . da_ssg_esc($coverRel) . '"' . $srcset
                   . ' alt="' . da_ssg_esc($titleText) . '" fetchpriority="high" decoding="async"'
                   . ' data-lightbox="1" data-lb-group="story"'
                   . ' data-lb-title="' . da_ssg_esc($titleText) . '"'
                   . ($coverResume !== '' ? ' data-lb-resume="' . da_ssg_esc($coverResume) . '"' : '')
                   . ">\n      </figure>\n";
    }

    $factsHtml = '';
    if ($kind === 'portofolio') {
        $areaRaw = trim((string)($item['area'] ?? ''));
        $areaClean = preg_replace('/\s*m(2|²)?\s*$/i', '', $areaRaw);
        $factPairs = [
            [$L ? 'Lokasi' : 'Location', trim((string)($item['location'] ?? ''))],
            [$L ? 'Tahun' : 'Year', trim((string)($item['year'] ?? ''))],
            [$L ? 'Luas' : 'Area', $areaClean !== '' ? $areaClean . ' m²' : ''],
            [$L ? 'Tipe' : 'Type', $types[$lang][$item['type'] ?? ''] ?? ''],
            [$L ? 'Lingkup' : 'Scope', $scopes[$lang][$item['scope'] ?? ''] ?? ''],
        ];
        $factItems = '';
        foreach ($factPairs as [$fk, $fv]) {
            if ($fv !== '') {
                $factItems .= '        <div><dt>' . da_ssg_esc($fk) . '</dt><dd>' . da_ssg_esc($fv) . "</dd></div>\n";
            }
        }
        if ($factItems !== '') {
            $factsHtml = "      <dl class=\"story__facts\">\n" . $factItems . "      </dl>\n";
        }
    }

    $metaLine = implode(' · ', array_filter([
        $L ? 'Oleh tim do/ing architecture' : 'By the do/ing architecture team',
        $dateDisp,
        $readMin . ' ' . ($L ? 'mnt baca' : 'min read'),
    ]));

    $ctaTitle = $kind === 'portofolio' ? ($L ? 'Punya rencana serupa?' : 'Planning something similar?') : ($L ? 'Punya rencana membangun?' : 'Planning to build?');
    $ctaBody = $L ? 'Ceritakan kebutuhan Anda, kami bantu mulai dari sketsa pertama.' : 'Tell us what you need and we will help from the very first sketch.';
    $ctaBtn = $L ? 'Diskusikan proyek' : 'Discuss your project';

    $shareKind = $kind === 'portofolio' ? 'portfolio' : 'journal';
    $shareLbl = $kind === 'portofolio'
        ? ($L ? 'Bagikan proyek ini' : 'Share this project')
        : ($L ? 'Bagikan artikel ini' : 'Share this article');
    $shareBtnLbl = $L ? 'Bagikan / IG Story' : 'Share / IG Story';
    $shareImg = trim((string)($item['cover'] ?? ''));
    $shareRowHtml = "        <div class=\"story__share-row\">\n"
                  . '          <p class="story__share-label">' . da_ssg_esc($shareLbl) . "</p>\n"
                  . '          <button type="button" class="btn btn--secondary btn--sm" data-share-open="1"'
                  . ' data-share-kind="' . da_ssg_esc($shareKind) . '"'
                  . ' data-share-id="' . da_ssg_esc((string)($item['slug'] ?? $item['id'] ?? '')) . '"'
                  . ' data-share-title="' . da_ssg_esc($titleText) . '"'
                  . ' data-share-eyebrow="' . da_ssg_esc($eyebrow) . '"'
                  . ' data-share-sub="' . da_ssg_esc($subText !== '' ? $subText : $descText) . '"'
                  . ' data-share-meta="' . da_ssg_esc($metaLine) . '"'
                  . ' data-share-image="' . da_ssg_esc($shareImg) . '">'
                  . da_ssg_esc($shareBtnLbl) . "</button>\n"
                  . "        </div>\n";

    $articleBody = "    <div class=\"container\">\n"
                 . '      <article class="story"' . ($fbId ? ' lang="id"' : '') . ">\n"
                 . '        <nav class="breadcrumb" aria-label="' . ($L ? 'Jejak navigasi' : 'Breadcrumb') . '"><ol>'
                 . '<li><a href="' . da_ssg_esc($homeHref) . '">' . da_ssg_esc($homeName) . '</a></li>'
                 . '<li><a href="' . da_ssg_esc($secHref) . '">' . da_ssg_esc($secName) . '</a></li>'
                 . '<li aria-current="page">' . da_ssg_esc($titleText) . "</li></ol></nav>\n"
                 . ($eyebrow !== '' ? '        <p class="eyebrow">' . da_ssg_esc($eyebrow) . "</p>\n" : '')
                 . '        <h1 class="story__title">' . da_ssg_esc($titleText) . "</h1>\n"
                 . ($subText !== '' ? '        <p class="story__sub">' . da_ssg_esc($subText) . "</p>\n" : '')
                 . '        <p class="story__meta">' . da_ssg_esc($metaLine) . "</p>\n"
                 . $coverHtml
                 . "        <div class=\"story__body\">\n" . $bodyBlocksHtml . "        </div>\n"
                 . $factsHtml
                 . $shareRowHtml
                 . "        <aside class=\"story__cta\">\n"
                 . '          <h2>' . da_ssg_esc($ctaTitle) . "</h2>\n"
                 . '          <p>' . da_ssg_esc($ctaBody) . "</p>\n"
                 . '          <a class="btn btn--primary" href="' . da_ssg_esc($contactHref) . '">' . da_ssg_esc($ctaBtn) . "</a>\n"
                 . "        </aside>\n"
                 . '        <p class="story__back"><a class="link-arrow" href="' . da_ssg_esc($backHref) . '">' . da_ssg_esc($backLabel) . "</a></p>\n"
                 . "      </article>\n"
                 . "    </div>\n";

    $canonUrl = DA_SITE_URL . '/' . $path;
    $idUrl = DA_SITE_URL . '/' . $idPath;
    $enUrl = DA_SITE_URL . '/' . $enPath;
    $ogImg = da_ssg_og_image($item, $siteRoot);

    $bcLd = [
        '@context' => 'https://schema.org',
        '@type'    => 'BreadcrumbList',
        'itemListElement' => [
            ['@type' => 'ListItem', 'position' => 1, 'name' => $homeName, 'item' => DA_SITE_URL . '/' . ($L ? '' : 'en/')],
            ['@type' => 'ListItem', 'position' => 2, 'name' => $secName, 'item' => DA_SITE_URL . '/' . ($kind === 'portofolio' ? ($L ? 'proyek/' : 'en/projects/') : ($L ? 'jurnal/' : 'en/journal/'))],
            ['@type' => 'ListItem', 'position' => 3, 'name' => $titleText, 'item' => $canonUrl],
        ],
    ];

    if ($kind === 'portofolio') {
        $mainLd = [
            '@context'   => 'https://schema.org',
            '@type'      => 'CreativeWork',
            'name'       => $titleText,
            'description'=> $descText,
            'dateCreated'=> (string)($item['year'] ?? substr($dateIso, 0, 4)),
            'creator'    => ['@id' => DA_SITE_URL . '/#organisasi', '@type' => 'Organization', 'name' => 'do/ing architecture'],
            'inLanguage' => $lang,
            'url'        => $canonUrl,
            'image'      => $ogImg,
        ];
        if (!empty($item['location'])) {
            $mainLd['locationCreated'] = ['@type' => 'Place', 'name' => (string)$item['location']];
        }
        if (!empty($item['type'])) {
            $mainLd['genre'] = $types[$lang][$item['type']] ?? (string)$item['type'];
        }
    } else {
        $mainLd = [
            '@context'      => 'https://schema.org',
            '@type'         => 'Article',
            'headline'      => $titleText,
            'description'   => $descText,
            'datePublished' => substr($dateIso, 0, 10),
            'dateModified'  => substr((string)($item['updated'] ?? $dateIso), 0, 10),
            'author'        => ['@id' => DA_SITE_URL . '/#organisasi', '@type' => 'Organization', 'name' => 'do/ing architecture'],
            'publisher'     => ['@id' => DA_SITE_URL . '/#organisasi'],
            'image'         => $ogImg,
            'inLanguage'    => $lang,
            'articleSection'=> $eyebrow,
            'mainEntityOfPage' => $canonUrl,
        ];
    }
    if ($seoKw !== '') {
        $mainLd['keywords'] = $seoKw;
    }

    $ldFlags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_PRETTY_PRINT;
    $schemaJson = json_encode([$bcLd, $mainLd], $ldFlags);
    $ldHtml = "  <script type=\"application/ld+json\">\n" . json_encode($bcLd, $ldFlags) . "\n  </script>\n"
            . "  <script type=\"application/ld+json\">\n" . json_encode($mainLd, $ldFlags) . "\n  </script>\n";
    $hreflangLinks = "  <link rel=\"alternate\" hreflang=\"id\" href=\"" . da_ssg_esc($idUrl) . "\">\n"
                   . "  <link rel=\"alternate\" hreflang=\"en\" href=\"" . da_ssg_esc($enUrl) . "\">\n"
                   . "  <link rel=\"alternate\" hreflang=\"x-default\" href=\"" . da_ssg_esc($idUrl) . "\">";

    // Pakai template Track D (_templates/public_{id,en}.html) jika tersedia
    if ($tplContent !== null && (str_contains($tplContent, '{{MAIN_HTML}}') || str_contains($tplContent, '{{BODY}}') || str_contains($tplContent, '{{CONTENT}}'))) {
        $repl = [
            '{{TITLE}}'          => da_ssg_esc($pageTitle),
            '{{DESCRIPTION}}'    => da_ssg_esc($descText),
            '{{DESC}}'           => da_ssg_esc($descText),
            '{{CANONICAL}}'      => da_ssg_esc($canonUrl),
            '{{OG_TITLE}}'       => da_ssg_esc($pageTitle),
            '{{OG_DESCRIPTION}}' => da_ssg_esc($descText),
            '{{OG_TYPE}}'        => 'article',
            '{{OG_URL}}'         => da_ssg_esc($canonUrl),
            '{{OG_IMAGE}}'       => da_ssg_esc($ogImg),
            '{{TWITTER_IMAGE}}'  => da_ssg_esc($ogImg),
            '{{HREFLANG_LINKS}}' => $hreflangLinks,
            '{{ALT_ID}}'         => da_ssg_esc($idUrl),
            '{{ALT_EN}}'         => da_ssg_esc($enUrl),
            '{{SCHEMA_JSON}}'    => $schemaJson,
            '{{JSONLD}}'         => $ldHtml,
            '{{LD_JSON}}'        => $ldHtml,
            '{{MAIN_HTML}}'      => $articleBody,
            '{{BODY}}'           => $articleBody,
            '{{CONTENT}}'        => $articleBody,
            '{{BASE_PATH}}'      => da_ssg_esc($rel),
            '{{ROOT}}'           => da_ssg_esc($rel),
            '{{YEAR}}'           => gmdate('Y'),
            '{{LANG_ID_URL}}'    => da_ssg_esc($rel . $idPath),
            '{{LANG_EN_URL}}'    => da_ssg_esc($rel . $enPath),
        ];
        $rendered = strtr($tplContent, $repl);
        if (!str_contains($rendered, '<!-- da-ssg-managed -->')) {
            $rendered = "<!-- da-ssg-managed -->\n" . $rendered;
        }
        return $rendered;
    }

    $navItems = $L
        ? [['Proyek', 'proyek/'], ['Layanan', 'layanan/'], ['Proses', 'proses/'], ['Studio', 'studio/'], ['Jurnal', 'jurnal/'], ['Kontak', 'kontak/']]
        : [['Projects', 'en/projects/'], ['Services', 'en/services/'], ['Process', 'en/process/'], ['Studio', 'en/studio/'], ['Journal', 'en/journal/'], ['Contact', 'en/contact/']];
    $curNav = $kind === 'portofolio' ? ($L ? 'proyek/' : 'en/projects/') : ($L ? 'jurnal/' : 'en/journal/');

    $navHtml = '';
    foreach ($navItems as [$nLbl, $nHref]) {
        $ac = $nHref === $curNav ? ' aria-current="page"' : '';
        $navHtml .= '        <li><a href="' . da_ssg_esc($rel . $nHref) . '"' . $ac . '>' . da_ssg_esc($nLbl) . "</a></li>\n";
    }
    $footerNavHtml = '';
    foreach ($navItems as [$nLbl, $nHref]) {
        $footerNavHtml .= '            <li><a href="' . da_ssg_esc($rel . $nHref) . '">' . da_ssg_esc($nLbl) . "</a></li>\n";
    }

    $svcItems = $L
        ? [['Design &amp; Build', 'layanan/jasa-design-and-build/'], ['Jasa arsitek', 'layanan/jasa-arsitek/'], ['Kontraktor rumah', 'layanan/kontraktor-rumah/'], ['Renovasi rumah', 'layanan/renovasi-rumah/'], ['Desain &amp; build interior', 'layanan/desain-interior/']]
        : [['Design &amp; Build', 'en/services/design-and-build/'], ['Architectural design', 'en/services/architectural-design/'], ['House construction', 'en/services/house-construction/'], ['House renovation', 'en/services/house-renovation/'], ['Interior design &amp; build', 'en/services/interior-design/']];
    $footerSvcHtml = '';
    foreach ($svcItems as [$sLbl, $sHref]) {
        $footerSvcHtml .= '            <li><a href="' . da_ssg_esc($rel . $sHref) . '">' . $sLbl . "</a></li>\n";
    }

    $waMsg = $L ? 'Halo%20doing%20architecture%2C%20saya%20ingin%20mendiskusikan%20proyek.' : 'Hello%20doing%20architecture%2C%20I%20would%20like%20to%20discuss%20a%20project.';
    $waIcon = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6c-2 0-4-.6-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8 1 3.9.8a3.3 3.3 0 0 0 2.2-1.5 2.7 2.7 0 0 0 .2-1.5c-.1-.2-.3-.3-.6-.4z"/></svg>';

    $ver = gmdate('YmdHi');
    return "<!-- da-ssg-managed -->\n<!DOCTYPE html>\n<html lang=\"{$lang}\">\n<head>\n"
         . "  <meta charset=\"utf-8\">\n"
         . "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n"
         . '  <title>' . da_ssg_esc($pageTitle) . "</title>\n"
         . '  <meta name="description" content="' . da_ssg_esc($descText) . "\">\n"
         . "  <meta name=\"robots\" content=\"index, follow, max-image-preview:large\">\n"
         . "  <meta name=\"author\" content=\"do/ing architecture\">\n"
         . '  <link rel="canonical" href="' . da_ssg_esc($canonUrl) . "\">\n"
         . '  <link rel="alternate" hreflang="id" href="' . da_ssg_esc($idUrl) . "\">\n"
         . '  <link rel="alternate" hreflang="en" href="' . da_ssg_esc($enUrl) . "\">\n"
         . '  <link rel="alternate" hreflang="x-default" href="' . da_ssg_esc($idUrl) . "\">\n"
         . "  <meta property=\"og:type\" content=\"article\">\n"
         . "  <meta property=\"og:site_name\" content=\"do/ing architecture\">\n"
         . '  <meta property="og:locale" content="' . ($L ? 'id_ID' : 'en_US') . "\">\n"
         . '  <meta property="og:locale:alternate" content="' . ($L ? 'en_US' : 'id_ID') . "\">\n"
         . '  <meta property="og:title" content="' . da_ssg_esc($pageTitle) . "\">\n"
         . '  <meta property="og:description" content="' . da_ssg_esc($descText) . "\">\n"
         . '  <meta property="og:url" content="' . da_ssg_esc($canonUrl) . "\">\n"
         . '  <meta property="og:image" content="' . da_ssg_esc($ogImg) . "\">\n"
         . "  <meta name=\"twitter:card\" content=\"summary_large_image\">\n"
         . '  <meta name="twitter:title" content="' . da_ssg_esc($pageTitle) . "\">\n"
         . '  <meta name="twitter:description" content="' . da_ssg_esc($descText) . "\">\n"
         . '  <meta name="twitter:image" content="' . da_ssg_esc($ogImg) . "\">\n"
         . '  <link rel="icon" href="' . da_ssg_esc($rel . 'favicon.svg') . "\" type=\"image/svg+xml\">\n"
         . '  <link rel="apple-touch-icon" href="' . da_ssg_esc($rel . 'assets/img/apple-touch-icon.png') . "\">\n"
         . '  <link rel="manifest" href="' . da_ssg_esc($rel . 'site.webmanifest') . "\">\n"
         . "  <meta name=\"theme-color\" content=\"#ffffff\">\n"
         . '  <link rel="stylesheet" href="' . da_ssg_esc($rel . 'assets/css/site.css?v=' . $ver) . "\">\n"
         . $ldHtml
         . "</head>\n<body>\n"
         . '  <a class="skip-link" href="#isi">' . ($L ? 'Langsung ke isi' : 'Skip to content') . "</a>\n"
         . "  <header class=\"site-header\">\n    <div class=\"container site-header__inner\">\n"
         . '      <a class="logo" href="' . da_ssg_esc($homeHref) . '"><img src="' . da_ssg_esc($rel . 'assets/img/logo.svg') . "\" alt=\"do/ing architecture\" width=\"190\" height=\"26\"></a>\n"
         . '      <nav class="nav" id="site-nav" aria-label="' . ($L ? 'Menu utama' : 'Main menu') . "\">\n        <ul>\n" . $navHtml . "        </ul>\n      </nav>\n"
         . "      <div class=\"header-tools\">\n"
         . '        <div class="lang-switch" role="group" aria-label="' . ($L ? 'Pilih bahasa' : 'Choose language') . '">'
         . '<a href="' . da_ssg_esc($rel . $idPath) . '" hreflang="id" lang="id"' . ($L ? ' aria-current="true"' : '') . '>ID</a>'
         . '<a href="' . da_ssg_esc($rel . $enPath) . '" hreflang="en" lang="en"' . (!$L ? ' aria-current="true"' : '') . ">EN</a></div>\n"
         . '        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">' . ($L ? 'Menu' : 'Menu') . "</button>\n"
         . "      </div>\n    </div>\n  </header>\n\n"
         . "  <main id=\"isi\">\n" . $articleBody . "  </main>\n\n"
         . "  <footer class=\"site-footer\">\n    <div class=\"container\">\n      <div class=\"grid\">\n"
         . '        <div class="span-3"><p class="logo"><img src="' . da_ssg_esc($rel . 'assets/img/logo.svg') . "\" alt=\"do/ing architecture\" width=\"190\" height=\"26\" loading=\"lazy\"></p>"
         . '<p data-cms-global="tagline">' . ($L ? 'Studio Design &amp; Build di Jakarta. Satu tim dari sketsa pertama sampai serah terima kunci.' : 'A Design &amp; Build studio in Jakarta. One team from the first sketch to the handover of keys.') . "</p></div>\n"
         . '        <div class="span-3"><h2>' . ($L ? 'Kontak' : 'Contact') . '</h2><address><span data-cms-global="address">'
         . ($L ? 'Jl. Lorem Ipsum No. 00<br>Kebayoran Baru, Jakarta Selatan 12000' : 'Jl. Lorem Ipsum No. 00<br>Kebayoran Baru, South Jakarta 12000')
         . "</span><br><br><a href=\"mailto:halo@doing-architecture.com\" data-cms-global=\"email\">halo@doing-architecture.com</a><br><a href=\"tel:+622100000000\" data-cms-global=\"phone\">+62 21 0000 0000</a></address></div>\n"
         . '        <div class="span-2"><h2>' . ($L ? 'Layanan' : 'Services') . "</h2><ul>\n" . $footerSvcHtml . "</ul></div>\n"
         . '        <div class="span-2"><h2>' . ($L ? 'Navigasi' : 'Navigation') . "</h2><ul>\n" . $footerNavHtml . "</ul></div>\n"
         . '        <div class="span-2"><h2>' . ($L ? 'Media sosial' : 'Social media') . "</h2><ul><li><a href=\"#\" data-cms-global=\"social_instagram\">Instagram</a></li><li><a href=\"#\" data-cms-global=\"social_linkedin\">LinkedIn</a></li><li><a href=\"#\" data-cms-global=\"social_maps\">Google Maps</a></li></ul></div>\n"
         . "      </div>\n      <div class=\"footer-bottom\">\n"
         . '        <p>© <span class="js-year">' . gmdate('Y') . '</span> do/ing architecture. <span data-cms-global="rights">' . ($L ? 'Hak cipta dilindungi.' : 'All rights reserved.') . "</span></p>\n"
         . '        <p><a href="' . da_ssg_esc($rel . 'portal/') . '">' . ($L ? 'Masuk' : 'Sign in') . "</a></p>\n"
         . "      </div>\n    </div>\n  </footer>\n\n"
         . '  <a class="wa-float" href="https://wa.me/62XXXXXXXXXX?text=' . $waMsg . '" aria-label="WhatsApp">' . $waIcon . "<span>WhatsApp</span></a>\n"
         . '  <script src="' . da_ssg_esc($rel . 'assets/data/site-content.js') . "\" defer></script>\n"
         . '  <script src="' . da_ssg_esc($rel . 'assets/js/site-content.js?v=' . $ver) . "\" defer></script>\n"
         . '  <script src="' . da_ssg_esc($rel . 'assets/js/site.js?v=' . $ver) . "\" defer></script>\n"
         . '  <script src="' . da_ssg_esc($rel . 'assets/js/share.js?v=' . $ver) . "\" defer></script>\n"
         . '  <script src="' . da_ssg_esc($rel . 'assets/js/chat.js?v=' . $ver) . "\" defer></script>\n"
         . "</body>\n</html>\n";
}

function da_ssg_write_atomic(string $path, string $content): void {
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $tmp = $path . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $content, LOCK_EX) === false || !@rename($tmp, $path)) {
        @unlink($tmp);
        throw new RuntimeException('Gagal menulis berkas statis: ' . $path);
    }
}

function da_ssg_default_base_routes(): array {
    return [
        ['id' => '', 'en' => 'en/', 'prio' => '1.0', 'lastmod' => '2026-12-03'],
        ['id' => 'proyek/', 'en' => 'en/projects/', 'prio' => '0.7', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/', 'en' => 'en/services/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'proses/', 'en' => 'en/process/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'studio/', 'en' => 'en/studio/', 'prio' => '0.7', 'lastmod' => '2026-12-03'],
        ['id' => 'jurnal/', 'en' => 'en/journal/', 'prio' => '0.7', 'lastmod' => '2026-12-03'],
        ['id' => 'kontak/', 'en' => 'en/contact/', 'prio' => '0.7', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/jasa-design-and-build/', 'en' => 'en/services/design-and-build/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/jasa-arsitek/', 'en' => 'en/services/architectural-design/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/kontraktor-rumah/', 'en' => 'en/services/house-construction/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/renovasi-rumah/', 'en' => 'en/services/house-renovation/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'layanan/desain-interior/', 'en' => 'en/services/interior-design/', 'prio' => '0.9', 'lastmod' => '2026-12-03'],
        ['id' => 'proyek/kabar/', 'en' => 'en/projects/stories/', 'prio' => '0.6', 'lastmod' => '2026-12-03'],
        ['id' => 'jurnal/baca/', 'en' => 'en/journal/read/', 'prio' => '0.4', 'lastmod' => '2026-12-03'],
    ];
}

function da_ssg_rebuild(PDO $db): array {
    $siteRoot = realpath(__DIR__ . '/../..');
    if ($siteRoot === false) {
        return ['generated' => 0, 'removed' => 0];
    }

    $tplId = is_file($siteRoot . '/_templates/public_id.html') ? @file_get_contents($siteRoot . '/_templates/public_id.html') : null;
    $tplEn = is_file($siteRoot . '/_templates/public_en.html') ? @file_get_contents($siteRoot . '/_templates/public_en.html') : null;
    if (!is_string($tplId)) {
        $tplId = null;
    }
    if (!is_string($tplEn)) {
        $tplEn = null;
    }

    $stPrev = $db->prepare("SELECT data_json FROM cms_settings WHERE kind = 'ssg_paths'");
    $stPrev->execute();
    $prevRaw = $stPrev->fetchColumn();
    $prevPaths = is_string($prevRaw) ? json_decode($prevRaw, true) : [];
    if (!is_array($prevPaths)) {
        $prevPaths = [];
    }

    $newPaths = [];
    $portItems = [];
    $jurItems = [];

    foreach (['portofolio', 'jurnal'] as $kind) {
        $st = $db->prepare("SELECT data_json FROM cms_items WHERE kind = ? AND status = 'tayang' ORDER BY sort_order ASC, updated_at DESC");
        $st->execute([$kind]);
        $reserved = $kind === 'portofolio' ? ['kabar', 'stories'] : ['baca', 'read'];

        foreach ($st->fetchAll() as $row) {
            $it = json_decode((string)$row['data_json'], true);
            if (!is_array($it) || ($it['status'] ?? '') !== 'tayang') {
                continue;
            }
            $slug = (string)($it['slug'] ?? '');
            if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) || in_array($slug, $reserved, true)) {
                continue;
            }
            if ($kind === 'portofolio') {
                $portItems[] = $it;
            } else {
                $jurItems[] = $it;
            }

            foreach (['id', 'en'] as $lg) {
                $relDir = ($kind === 'portofolio'
                    ? ($lg === 'id' ? 'proyek/' : 'en/projects/')
                    : ($lg === 'id' ? 'jurnal/' : 'en/journal/')) . $slug;
                $indexPath = $siteRoot . '/' . $relDir . '/index.html';

                // Lindungi halaman statis bawaan yang bukan dikelola SSG
                if (is_file($indexPath) && !in_array($relDir, $prevPaths, true)) {
                    $head = @file_get_contents($indexPath, false, null, 0, 1024);
                    if (!is_string($head) || !str_contains($head, '<!-- da-ssg-managed -->')) {
                        continue;
                    }
                }

                $html = da_ssg_build_page($kind, $it, $lg, $siteRoot, $lg === 'id' ? $tplId : $tplEn);
                da_ssg_write_atomic($indexPath, $html);
                $newPaths[] = $relDir;
            }
        }
    }

    $newPaths = array_values(array_unique($newPaths));
    $removed = 0;
    foreach (array_diff($prevPaths, $newPaths) as $oldRel) {
        if (!is_string($oldRel) || !preg_match('#^(?:proyek|en/projects|jurnal|en/journal)/[a-z0-9]+(?:-[a-z0-9]+)*$#', $oldRel)) {
            continue;
        }
        $oldDir = $siteRoot . '/' . $oldRel;
        $oldIdx = $oldDir . '/index.html';
        if (is_file($oldIdx)) {
            $head = @file_get_contents($oldIdx, false, null, 0, 1024);
            if (is_string($head) && str_contains($head, '<!-- da-ssg-managed -->')) {
                @unlink($oldIdx);
                @rmdir($oldDir);
                $removed++;
            }
        }
    }

    $db->prepare('REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES (?, ?, 1, ?, ?)')
       ->execute(['ssg_paths', json_encode($newPaths, JSON_UNESCAPED_SLASHES), 'ssg', da_now()]);

    // Bangun ulang sitemap.xml
    $baseRoutes = da_ssg_default_base_routes();
    $baseTplFile = $siteRoot . '/_templates/sitemap_base.json';
    if (is_file($baseTplFile)) {
        $parsedBase = json_decode((string)@file_get_contents($baseTplFile), true);
        if (is_array($parsedBase) && !empty($parsedBase)) {
            $baseRoutes = $parsedBase;
        }
    }

    $urlMap = [];
    $addPair = static function (string $idRel, string $enRel, string $lastmod, string $prio) use (&$urlMap): void {
        $idUrl = DA_SITE_URL . '/' . ltrim($idRel, '/');
        $enUrl = DA_SITE_URL . '/' . ltrim($enRel, '/');
        if ($idRel === '') {
            $idUrl = DA_SITE_URL . '/';
        }
        $urlMap[$idUrl] = ['loc' => $idUrl, 'id' => $idUrl, 'en' => $enUrl, 'lastmod' => $lastmod, 'prio' => $prio];
        $urlMap[$enUrl] = ['loc' => $enUrl, 'id' => $idUrl, 'en' => $enUrl, 'lastmod' => $lastmod, 'prio' => $prio];
    };

    foreach ($baseRoutes as $br) {
        if (!is_array($br)) {
            continue;
        }
        $idR = (string)($br['id'] ?? $br['loc'] ?? '');
        $enR = (string)($br['en'] ?? $br['alt_en'] ?? $idR);
        $lm = (string)($br['lastmod'] ?? '2026-12-03');
        $pr = (string)($br['prio'] ?? $br['priority'] ?? '0.7');
        $idR = str_replace(DA_SITE_URL . '/', '', $idR);
        $enR = str_replace(DA_SITE_URL . '/', '', $enR);
        $addPair($idR, $enR, $lm, $pr);
    }

    foreach ($portItems as $it) {
        $slug = (string)$it['slug'];
        $lm = substr((string)($it['updated'] ?? $it['publishedAt'] ?? da_today()), 0, 10);
        $addPair('proyek/' . $slug . '/', 'en/projects/' . $slug . '/', $lm, '0.7');
    }
    foreach ($jurItems as $it) {
        $slug = (string)$it['slug'];
        $lm = substr((string)($it['updated'] ?? $it['publishedAt'] ?? da_today()), 0, 10);
        $addPair('jurnal/' . $slug . '/', 'en/journal/' . $slug . '/', $lm, '0.7');
    }

    $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
         . "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">\n";
    foreach ($urlMap as $u) {
        $xml .= "  <url>\n"
              . '    <loc>' . da_ssg_esc($u['loc']) . "</loc>\n"
              . '    <lastmod>' . da_ssg_esc($u['lastmod']) . "</lastmod>\n"
              . '    <priority>' . da_ssg_esc($u['prio']) . "</priority>\n"
              . '    <xhtml:link rel="alternate" hreflang="id" href="' . da_ssg_esc($u['id']) . "\"/>\n"
              . '    <xhtml:link rel="alternate" hreflang="en" href="' . da_ssg_esc($u['en']) . "\"/>\n"
              . '    <xhtml:link rel="alternate" hreflang="x-default" href="' . da_ssg_esc($u['id']) . "\"/>\n"
              . "  </url>\n";
    }
    $xml .= "</urlset>\n";
    da_ssg_write_atomic($siteRoot . '/sitemap.xml', $xml);

    // Bangun ulang llms.txt dari data CMS global + portofolio + jurnal + tim (ramah mesin AI & search engine)
    $scGlobal = [];
    try {
        $rawSc = $db->query("SELECT data_json FROM cms_settings WHERE kind = 'site_content' LIMIT 1")->fetchColumn();
        if (is_string($rawSc) && $rawSc !== '') {
            $decSc = json_decode($rawSc, true);
            if (is_array($decSc) && is_array($decSc['global'] ?? null)) {
                $scGlobal = $decSc['global'];
            }
        }
    } catch (Throwable $e) {
    }
    $gEmail = trim((string)($scGlobal['email'] ?? '')) ?: 'halo@doing-architecture.com';
    $gPhone = trim((string)($scGlobal['phone'] ?? '')) ?: '+62 21 0000 0000';
    $gWaDisp = trim((string)($scGlobal['wa_display'] ?? '')) ?: (trim((string)($scGlobal['wa_float_num'] ?? $scGlobal['wa_num'] ?? '')) ?: '+62 8XX XXXX XXXX');
    $gAddr = trim((string)($scGlobal['address_id'] ?? '')) ?: 'Kebayoran Baru, Jakarta Selatan, DKI Jakarta, Indonesia';
    $gArea = trim((string)($scGlobal['seo_service_area'] ?? '')) ?: 'Jakarta, Bogor, Depok, Tangerang, Bekasi';
    $gSummary = trim((string)($scGlobal['seo_ai_summary_id'] ?? '')) ?: 'do/ing architecture (juga ditulis "Do/ing Architecture" atau "doingarchitecture") adalah studio Design & Build di Jakarta Selatan, Indonesia. Satu tim menangani desain arsitektur, desain interior, RAB terbuka, perizinan (PBG), dan konstruksi sampai serah terima kunci.';
    $gKeywords = trim((string)($scGlobal['seo_keywords_id'] ?? ''));

    $llms = "# do/ing architecture\n\n"
          . "> {$gSummary} Area layanan: {$gArea}.\n\n"
          . "Fakta singkat:\n"
          . "- Nama: do/ing architecture\n"
          . "- Jenis usaha: studio arsitektur dan kontraktor (Design & Build)\n"
          . "- Lokasi: {$gAddr}\n"
          . "- Area layanan: {$gArea}\n"
          . "- Layanan: Design & Build, jasa arsitek, kontraktor rumah, renovasi rumah, desain & build interior\n"
          . "- Pembeda: Design & Build satu pintu — satu kontrak, satu penanggung jawab, dari konsep sampai serah terima kunci\n"
          . "- Bahasa: Indonesia, English\n"
          . "- Kontak: {$gEmail} · {$gPhone} · WhatsApp {$gWaDisp}\n"
          . ($gKeywords !== '' ? "- Topik & Kata Kunci: {$gKeywords}\n" : '')
          . "- Situs: https://www.doing-architecture.com/\n\n"
          . <<<'TXT'
## Layanan
- [Jasa Design & Build rumah di Jakarta](https://www.doing-architecture.com/layanan/jasa-design-and-build/): Satu tim untuk desain, RAB, perizinan, dan konstruksi. Anda cukup memegang satu kontrak dan satu penanggung jawab, dari konsultasi pertama sampai serah terima kunci.
- [Jasa arsitek & desain rumah di Jakarta](https://www.doing-architecture.com/layanan/jasa-arsitek/): Desain rumah dan bangunan yang siap dibangun: dari konsep, gambar kerja, sampai RAB dan spesifikasi teknis. Disusun bersama tim lapangan agar tidak meleset saat konstruksi.
- [Kontraktor bangun rumah di Jakarta](https://www.doing-architecture.com/layanan/kontraktor-rumah/): Pembangunan rumah dan ruang usaha oleh tim kami sendiri, dengan RAB terbuka per item pekerjaan, jadwal Kurva S, dan laporan progres mingguan.
- [Jasa renovasi rumah di Jakarta](https://www.doing-architecture.com/layanan/renovasi-rumah/): Renovasi ringan sampai total, termasuk tambah lantai. Kami cek kondisi bangunan dulu, lalu mendesain dan membangunnya dalam satu tim.
- [Jasa desain & build interior di Jakarta](https://www.doing-architecture.com/layanan/desain-interior/): Desain interior rumah, apartemen, dan ruang usaha, lengkap dengan pembuatan furnitur built-in dan pemasangan oleh tim kami.

## Halaman utama
- [Beranda](https://www.doing-architecture.com/): ringkasan studio, proyek pilihan, kontak cepat
- [Proses Design & Build](https://www.doing-architecture.com/proses/): tahapan, termin pembayaran, FAQ
- [Proyek](https://www.doing-architecture.com/proyek/): portofolio rumah, komersial, interior, renovasi
- [Studio](https://www.doing-architecture.com/studio/): profil, tim, pendekatan, nilai
- [Jurnal](https://www.doing-architecture.com/jurnal/): panduan membangun dan catatan lapangan
- [Kontak](https://www.doing-architecture.com/kontak/): WhatsApp, email, alamat, form brief proyek

## Proyek

TXT;

    $seenProj = [];
    foreach ($portItems as $it) {
        $slug = (string)$it['slug'];
        $url = DA_SITE_URL . '/proyek/' . $slug . '/';
        $seenProj[$url] = true;
        $t = trim((string)($it['t']['id']['title'] ?? $slug));
        $meta = implode(', ', array_filter([
            ucfirst((string)($it['type'] ?? '')),
            (string)($it['scope'] ?? ''),
            (string)($it['location'] ?? ''),
            (string)($it['year'] ?? ''),
        ]));
        $llms .= "- [{$t}]({$url})" . ($meta !== '' ? ": {$meta}" : '') . "\n";
    }
    // V1.0: tanpa proyek/jurnal contoh statis; daftar hanya dari CMS (status tayang).

    $llms .= "\n## Jurnal\n";

    foreach ($jurItems as $it) {
        $slug = (string)$it['slug'];
        $url = DA_SITE_URL . '/jurnal/' . $slug . '/';
        $t = trim((string)($it['t']['id']['title'] ?? $slug));
        $sum = trim((string)($it['t']['id']['summary'] ?? $it['t']['id']['sub'] ?? ''));
        $llms .= "- [{$t}]({$url})" . ($sum !== '' ? ": {$sum}" : '') . "\n";
    }

    $llms .= <<<'TXT'

## English
- [Home](https://www.doing-architecture.com/en/)
- [Process](https://www.doing-architecture.com/en/process/)
- [Projects](https://www.doing-architecture.com/en/projects/)
- [Studio](https://www.doing-architecture.com/en/studio/)
- [Contact](https://www.doing-architecture.com/en/contact/)
- [Design & Build services in Jakarta](https://www.doing-architecture.com/en/services/design-and-build/)
- [Architectural and house design services in Jakarta](https://www.doing-architecture.com/en/services/architectural-design/)
- [House construction contractor in Jakarta](https://www.doing-architecture.com/en/services/house-construction/)
- [House renovation services in Jakarta](https://www.doing-architecture.com/en/services/house-renovation/)
- [Interior design and build services in Jakarta](https://www.doing-architecture.com/en/services/interior-design/)

## Optional
- [Profil lengkap untuk AI](https://www.doing-architecture.com/llms-full.txt)

TXT;

    da_ssg_write_atomic($siteRoot . '/llms.txt', $llms);

    return ['generated' => count($newPaths), 'removed' => $removed];
}

function da_validate_cms_item(string $kind, mixed $it): array {
    if (!is_array($it) || empty($it['id'])) {
        da_json(['ok' => false, 'message' => 'Struktur entri CMS tidak valid.'], 400);
    }
    $id = trim((string)$it['id']);
    if (!preg_match('/^[A-Za-z0-9_-]{2,64}$/', $id)) {
        da_json(['ok' => false, 'message' => 'ID entri tidak valid.'], 400);
    }
    $it['id'] = $id;
    unset($it['_seed']);

    if ($kind === 'tim') {
        if (!da_safe_img_url(isset($it['photo']) ? (string)$it['photo'] : '')) {
            da_json(['ok' => false, 'message' => 'Format foto tim tidak diizinkan.'], 400);
        }
        return $it;
    }

    if (!is_array($it['t'] ?? null)) {
        da_json(['ok' => false, 'message' => 'Struktur konten terjemahan tidak valid.'], 400);
    }
    if (!da_safe_img_url(isset($it['cover']) ? (string)$it['cover'] : '')) {
        da_json(['ok' => false, 'message' => 'Format gambar sampul tidak diizinkan.'], 400);
    }
    if (isset($it['ogImage']) && !da_safe_img_url((string)$it['ogImage'])) {
        da_json(['ok' => false, 'message' => 'Format gambar OG tidak diizinkan.'], 400);
    }

    $slug = trim((string)($it['slug'] ?? ''));
    if ($slug !== '') {
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) {
            da_json(['ok' => false, 'message' => 'Slug hanya boleh huruf kecil, angka, dan tanda minus.'], 400);
        }
        $reserved = $kind === 'portofolio' ? ['kabar', 'stories'] : ['baca', 'read'];
        if (in_array($slug, $reserved, true)) {
            da_json(['ok' => false, 'message' => 'Slug "' . $slug . '" dicadangkan oleh sistem.'], 400);
        }
        $it['slug'] = $slug;
    }

    foreach (['id', 'en'] as $lg) {
        $blocks = $it['t'][$lg]['blocks'] ?? [];
        if (is_array($blocks)) {
            foreach ($blocks as $b) {
                if (!is_array($b)) {
                    continue;
                }
                if (($b['k'] ?? '') === 'img' && !da_safe_img_url(isset($b['src']) ? (string)$b['src'] : '')) {
                    da_json(['ok' => false, 'message' => 'Format gambar isi tidak diizinkan.'], 400);
                }
                if (($b['k'] ?? '') === 'p' && is_array($b['runs'] ?? null)) {
                    foreach ($b['runs'] as $r) {
                        if (is_array($r) && !empty($r['a']) && !da_safe_url((string)$r['a'])) {
                            da_json(['ok' => false, 'message' => 'Tautan di dalam paragraf harus memakai http:// atau https://.'], 400);
                        }
                    }
                }
            }
        }
    }

    return $it;
}

/* ==================== Endpoint HTTP Handler ==================== */
// Dipakai sebagai pustaka (mis. pemulihan setelah deploy di paths.php): berhenti sebelum bagian endpoint.
if (defined('DA_SYNC_AS_LIB')) {
    return;
}

set_exception_handler(function (Throwable $e): void {
    error_log('sync.php: ' . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['ok' => false, 'message' => 'Kesalahan server CMS: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
});

da_api_headers('application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');
header('X-LiteSpeed-Cache-Control: no-cache');
$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $user = da_require_auth();
    $kind = (string)($_GET['kind'] ?? '');
    if (!in_array($kind, ['portofolio', 'jurnal', 'tim'], true)) {
        da_json(['ok' => false, 'message' => 'Jenis CMS tidak valid.'], 400);
    }

    $st = $db->prepare('SELECT data_json FROM cms_items WHERE kind = ? ORDER BY sort_order ASC, updated_at DESC');
    $st->execute([$kind]);
    $items = [];
    foreach ($st->fetchAll() as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (is_array($d)) {
            $items[] = $d;
        }
    }

    $sSt = $db->prepare('SELECT data_json, version FROM cms_settings WHERE kind = ?');
    $sSt->execute([$kind]);
    $sRow = $sSt->fetch();
    $version = $sRow ? (int)$sRow['version'] : 1;
    $settings = $sRow ? json_decode((string)$sRow['data_json'], true) : [];
    if (!is_array($settings) || empty($settings)) {
        $settings = new stdClass();
    }

    da_json([
        'ok'       => true,
        'kind'     => $kind,
        'version'  => $version,
        'items'    => $items,
        'settings' => $settings,
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$user = da_require_auth();
$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

$kind = (string)($in['kind'] ?? '');
if (!in_array($kind, ['portofolio', 'jurnal', 'tim'], true)) {
    da_json(['ok' => false, 'message' => 'Jenis data CMS tidak valid.'], 400);
}

$action = (string)($in['action'] ?? 'publish');
$userLv = da_tier_level((string)$user['tier']);
$div = strtolower(trim((string)($user['division'] ?? '')));
$isHead = $userLv >= 5 || ($userLv === 4 && $div !== '') || da_user_custom_authority($user, 'cms_portfolio');
$isEditorAllowed = $isHead || ($kind === 'jurnal' && $userLv >= 2 && in_array($div, ['desain', 'administrasi', 'jurnalis'], true))
                   || ($kind === 'jurnal' && str_contains(strtolower((string)$user['tier']), 'jurnalis'));

if (!da_user_can_deck($user, 'D10')) {
    da_json(['ok' => false, 'message' => 'Akun Anda belum memiliki akses ke CMS Publik (D10).'], 403);
}
if (!$isEditorAllowed && !($kind === 'jurnal' && $userLv >= 2)) {
    da_json(['ok' => false, 'message' => 'Hanya CEO, Head, atau peran berwewenang Portofolio yang boleh menyinkronkan bagian ini.'], 403);
}

// Cek optimistic locking versi bila dikirim oleh klien
$sSt = $db->prepare('SELECT version, data_json FROM cms_settings WHERE kind = ?');
$sSt->execute([$kind]);
$sRow = $sSt->fetch();
$curVersion = $sRow ? (int)$sRow['version'] : 1;
if (array_key_exists('version', $in) && $in['version'] !== null && (int)$in['version'] !== $curVersion) {
    da_json([
        'ok'       => false,
        'conflict' => true,
        'version'  => $curVersion,
        'message'  => 'Data sudah diperbarui oleh pengguna lain. Muat ulang sebelum menyimpan.',
    ], 409);
}

$now = da_now();

if ($action === 'upsert_item') {
    $it = da_validate_cms_item($kind, $in['item'] ?? null);
    $status = (string)($it['status'] ?? 'draf');
    if (!$isHead) {
        if ($kind !== 'jurnal') {
            da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh mengubah ' . $kind . '.'], 403);
        }
        if ($status === 'tayang') {
            da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh menerbitkan artikel ke situs publik.'], 403);
        }
    }

    $stOld = $db->prepare('SELECT status FROM cms_items WHERE kind = ? AND id = ?');
    $stOld->execute([$kind, $it['id']]);
    $oldStatus = (string)($stOld->fetchColumn() ?: '');

    if ($oldStatus === 'tayang' && !$isHead) {
        da_json(['ok' => false, 'message' => 'Artikel yang sudah tayang hanya bisa disunting oleh CEO atau Head.'], 403);
    }

    $it['updated'] = $now;
    if ($status === 'tayang' && empty($it['publishedAt'])) {
        $it['publishedAt'] = $now;
    }

    $db->prepare('
        REPLACE INTO cms_items (kind, id, slug, sort_order, status, data_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $kind,
        $it['id'],
        (string)($it['slug'] ?? ''),
        da_cms_order_num($it),
        $status,
        json_encode($it, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $user['username'],
        $now,
    ]);

    if ($kind === 'tim') {
        da_sync_studio_to_user($db, $it, $now);
    }

    $nextVer = da_bump_cms_version($db, $kind, $user['username']);
    $resJs = null;
    $ssg = null;
    if ($status === 'tayang' || $oldStatus === 'tayang') {
        $resJs = da_write_cms_js($db, $kind, $user['username']);
        if ($kind !== 'tim') {
            try {
                $ssg = da_ssg_rebuild($db);
            } catch (Throwable $e) {
                error_log('sync.php ssg upsert: ' . $e->getMessage());
                $ssg = ['error' => $e->getMessage()];
            }
        }
    }

    da_audit($db, $user['username'], 'Simpan CMS ' . $kind, $it['id'], ['status' => $status]);
    da_json([
        'ok'      => true,
        'version' => $nextVer,
        'item'    => $it,
        'count'   => $resJs ? $resJs['count'] : null,
        'ssg'     => $ssg,
        'message' => $status === 'tayang' ? 'Tersimpan dan langsung tayang di situs publik.' : 'Tersimpan di server.',
    ]);
}

if ($action === 'delete_item') {
    $id = trim((string)($in['id'] ?? ''));
    if ($id === '') {
        da_json(['ok' => false, 'message' => 'ID entri wajib diisi.'], 400);
    }
    $stOld = $db->prepare('SELECT status, data_json FROM cms_items WHERE kind = ? AND id = ?');
    $stOld->execute([$kind, $id]);
    $row = $stOld->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Entri tidak ditemukan.'], 404);
    }
    $oldItem = json_decode((string)$row['data_json'], true) ?: [];
    if (!$isHead) {
        $isMine = strcasecmp((string)($oldItem['authorUser'] ?? ''), $user['username']) === 0;
        if ($kind !== 'jurnal' || $row['status'] === 'tayang' || !$isMine) {
            da_json(['ok' => false, 'message' => 'Anda tidak berwenang menghapus entri ini.'], 403);
        }
    }

    $db->prepare('DELETE FROM cms_items WHERE kind = ? AND id = ?')->execute([$kind, $id]);
    if ($kind === 'tim' && !empty($oldItem['accountUsername'])) {
        $db->prepare('UPDATE users SET show_on_studio = 0, updated_at = ? WHERE username = ?')
           ->execute([$now, (string)$oldItem['accountUsername']]);
    }

    $nextVer = da_bump_cms_version($db, $kind, $user['username']);
    $resJs = null;
    $ssg = null;
    if ($row['status'] === 'tayang') {
        $resJs = da_write_cms_js($db, $kind, $user['username']);
        if ($kind !== 'tim') {
            try {
                $ssg = da_ssg_rebuild($db);
            } catch (Throwable $e) {
                error_log('sync.php ssg delete: ' . $e->getMessage());
                $ssg = ['error' => $e->getMessage()];
            }
        }
    }

    da_audit($db, $user['username'], 'Hapus CMS ' . $kind, $id);
    da_json([
        'ok'      => true,
        'version' => $nextVer,
        'id'      => $id,
        'count'   => $resJs ? $resJs['count'] : null,
        'ssg'     => $ssg,
        'message' => 'Entri dihapus dan situs publik diperbarui.',
    ]);
}

if ($action === 'save_settings') {
    if (!$isHead) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang dapat mengubah pengaturan situs.'], 403);
    }
    $settings = $in['settings'] ?? null;
    if (!is_array($settings)) {
        da_json(['ok' => false, 'message' => 'Format pengaturan tidak valid.'], 400);
    }
    $settings['updated'] = $now;
    $settings['by'] = $user['username'];

    $nextVer = $curVersion + 1;
    $db->prepare('REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)')
       ->execute([$kind, json_encode($settings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $nextVer, $user['username'], $now]);

    if ($kind === 'jurnal') {
        da_write_cms_js($db, 'jurnal', $user['username']);
    }
    da_audit($db, $user['username'], 'Ubah pengaturan ' . $kind, '');
    da_json(['ok' => true, 'version' => $nextVer, 'settings' => $settings, 'message' => 'Pengaturan tersimpan.']);
}

if ($action === 'reorder') {
    if (!$isHead) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh mengatur urutan.'], 403);
    }
    $orderIds = $in['orderIds'] ?? null;
    if (!is_array($orderIds) || empty($orderIds)) {
        da_json(['ok' => false, 'message' => 'Daftar urutan ID tidak valid.'], 400);
    }

    $db->beginTransaction();
    try {
        $stSel = $db->prepare('SELECT id, data_json FROM cms_items WHERE kind = ? AND id = ?');
        $stUpd = $db->prepare('UPDATE cms_items SET sort_order = ?, data_json = ?, updated_by = ?, updated_at = ? WHERE kind = ? AND id = ?');
        $pos = 1;
        foreach ($orderIds as $rawId) {
            $id = trim((string)$rawId);
            if ($id === '') {
                continue;
            }
            $stSel->execute([$kind, $id]);
            $row = $stSel->fetch();
            if (!$row) {
                continue;
            }
            $d = json_decode((string)$row['data_json'], true);
            if (!is_array($d)) {
                continue;
            }
            $d['order'] = $pos;
            $d['updated'] = $now;
            $stUpd->execute([
                $pos,
                json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $user['username'],
                $now,
                $kind,
                $id,
            ]);
            $pos++;
        }
        $nextVer = da_bump_cms_version($db, $kind, $user['username']);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal menyimpan urutan: ' . $e->getMessage()], 500);
    }

    $resJs = da_write_cms_js($db, $kind, $user['username']);
    $stAll = $db->prepare('SELECT data_json FROM cms_items WHERE kind = ? ORDER BY sort_order ASC, updated_at DESC');
    $stAll->execute([$kind]);
    $allItems = [];
    foreach ($stAll->fetchAll() as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (is_array($d)) {
            $allItems[] = $d;
        }
    }

    da_audit($db, $user['username'], 'Urutkan CMS ' . $kind, ($pos - 1) . ' item');
    da_json([
        'ok'      => true,
        'version' => $nextVer,
        'items'   => $allItems,
        'count'   => $resJs['count'],
        'message' => 'Urutan tersimpan dan langsung disinkronkan ke situs publik.',
    ]);
}

if ($action === 'publish') {
    if (!$isHead) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh menyinkronkan ke situs publik.'], 403);
    }
    $items = $in['items'] ?? null;
    if (!is_array($items)) {
        da_json(['ok' => false, 'message' => 'Daftar item tidak valid.'], 400);
    }
    if (count($items) === 0 && empty($in['allowEmpty'])) {
        da_json(['ok' => false, 'message' => 'Daftar item kosong ditolak demi mencegah penghapusan situs secara tidak sengaja.'], 400);
    }

    $cleanItems = [];
    foreach ($items as $rawIt) {
        $cleanItems[] = da_validate_cms_item($kind, $rawIt);
    }

    $db->beginTransaction();
    try {
        if ($kind === 'jurnal' && is_array($in['settings'] ?? null)) {
            $settings = $in['settings'];
            $db->prepare('REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)')
               ->execute(['jurnal', json_encode($settings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $curVersion, $user['username'], $now]);
        }

        $submittedIds = [];
        $ins = $db->prepare('
            REPLACE INTO cms_items (kind, id, slug, sort_order, status, data_json, updated_by, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ');
        foreach ($cleanItems as $it) {
            $submittedIds[] = $it['id'];
            $stVal = (string)($it['status'] ?? 'tayang');
            if ($stVal === 'dihapus') {
                $db->prepare('DELETE FROM cms_items WHERE kind = ? AND id = ?')->execute([$kind, $it['id']]);
                continue;
            }
            $ins->execute([
                $kind,
                $it['id'],
                (string)($it['slug'] ?? ''),
                da_cms_order_num($it),
                $stVal,
                json_encode($it, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $user['username'],
                (string)($it['updated'] ?? $now),
            ]);

            if ($kind === 'tim') {
                da_sync_studio_to_user($db, $it, $now);
            }
        }

        // Tangani entri lama yang ditarik dari daftar tayang
        $existingRows = $db->prepare('SELECT id, status, data_json FROM cms_items WHERE kind = ?');
        $existingRows->execute([$kind]);
        $replaceAll = !empty($in['replaceAll']);
        foreach ($existingRows->fetchAll() as $er) {
            if (in_array((string)$er['id'], $submittedIds, true)) {
                continue;
            }
            if ($replaceAll) {
                $db->prepare('DELETE FROM cms_items WHERE kind = ? AND id = ?')->execute([$kind, $er['id']]);
            } elseif ($er['status'] === 'tayang') {
                $d = json_decode((string)$er['data_json'], true);
                if (is_array($d)) {
                    $d['status'] = 'draf';
                    $d['updated'] = $now;
                    $db->prepare("UPDATE cms_items SET status = 'draf', data_json = ?, updated_by = ?, updated_at = ? WHERE kind = ? AND id = ?")
                       ->execute([json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now, $kind, $er['id']]);
                }
            }
        }

        $nextVer = da_bump_cms_version($db, $kind, $user['username']);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal menyimpan data CMS: ' . $e->getMessage()], 500);
    }

    $resJs = da_write_cms_js($db, $kind, $user['username']);
    $ssg = null;
    if ($kind !== 'tim') {
        try {
            $ssg = da_ssg_rebuild($db);
        } catch (Throwable $e) {
            error_log('sync.php ssg publish: ' . $e->getMessage());
            $ssg = ['error' => $e->getMessage()];
        }
    }

    da_audit($db, $user['username'], 'Sinkron ' . $kind . ' ke situs', $resJs['file'], ['count' => $resJs['count']]);

    da_json([
        'ok'      => true,
        'version' => $nextVer,
        'count'   => $resJs['count'],
        'file'    => $resJs['file'],
        'ssg'     => $ssg,
        'message' => 'Berhasil disinkronkan ke situs publik (' . $resJs['count'] . ' item tayang).',
    ]);
}

da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
