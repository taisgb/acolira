#!/usr/bin/env python3
"""Inventário estático do arq.zip do Acolira; NÃO extrai nem lê conteúdo de .env."""
from pathlib import Path
from collections import Counter, defaultdict
import zipfile, json, re, hashlib, posixpath, os

ROOT = Path(__file__).resolve().parent.parent
ZIP = ROOT/'arq.zip'
OUT = ROOT/'acolira-etapa00'/'baseline-estatico.json'
IGNORE_DIRS = ('/dist/','/.next/','/node_modules/','/.expo/','/test-results/','/playwright-report/')
SENSITIVE = re.compile(r'(?:^|/)(?:\.env(?:\..*)?|.*(?:secret|credentials|service-account|firebase-adminsdk).*)$', re.I)
SOURCE_EXT = ('.ts','.tsx','.js','.mjs','.cjs','.css')

def is_safe(path):
    return not SENSITIVE.search(path) and not path.endswith(('.pem','.key','.p12','.pfx'))

def is_active(path):
    return not any(d in path for d in IGNORE_DIRS) and not any(s in path for s in ('.bak','.backup-'))

with zipfile.ZipFile(ZIP) as z:
    names = [i.filename for i in z.infolist() if not i.is_dir()]
    present = set(names)
    all_bytes = {i.filename:i.file_size for i in z.infolist() if not i.is_dir()}
    def read(name): return z.read(name).decode('utf-8-sig',errors='replace') if name in present and is_safe(name) else ''
    def under(prefix, suffix=None,active=True):
        ns=[x for x in names if x.startswith('arq/'+prefix) and (not suffix or x.endswith(suffix))]
        if active: ns=[x for x in ns if is_active(x)]
        return ns
    sources=[n for n in names if n.startswith(('arq/apps/api/','arq/apps/web/','arq/apps/mobile/','arq/packages/')) and is_safe(n) and is_active(n) and n.endswith(SOURCE_EXT)]
    wsrc=under('apps/web/src/')
    apisrc=under('apps/api/src/')
    msrc=under('apps/mobile/src/')
    css=under('apps/web/src/styles/','.css')
    module_names=sorted({n.split('/')[5] for n in under('apps/api/src/modules/') if len(n.split('/'))>5})
    def test_count(path):return sum(1 for n in names if n.startswith('arq/'+path) and n.endswith(('.test.ts','.test.tsx','.test.mjs','.spec.ts','.spec.tsx')))
    tests={'api_unit_files': test_count('apps/api/test/unit/'),'api_integration_files':test_count('apps/api/test/integration/'),'web_unit_files':test_count('apps/web/test/unit/'),'web_e2e_files':test_count('apps/web/test/browser/'),'mobile_node_test_files':len([n for n in under('apps/mobile/scripts/') if re.search(r'(test-.+\.mjs|\.test\.[cm]?js)$',n)])}
    manifest_paths=['arq/apps/api/package.json','arq/apps/web/package.json','arq/apps/mobile/package.json','arq/packages/contracts/package.json','arq/packages/design-tokens/package.json','arq/packages/config/package.json']
    manifest={p.removeprefix('arq/'): {k:v for k,v in json.loads(read(p)).items() if k in ('name','version','scripts','engines','main','exports')} for p in manifest_paths}
    globalscss=read('arq/apps/web/src/app/globals.css')
    imports=re.findall(r'@import\s+[\"\']([^\"\']+)[\"\']',globalscss)
    cssrefs=[posixpath.normpath(posixpath.join('arq/apps/web/src/app/',p)) for p in imports if p.startswith('.')]
    css_missing=[n.removeprefix('arq/') for n in cssrefs if n not in present]
    styles_not_direct_global=[n.removeprefix('arq/') for n in css if n not in set(cssrefs)]
    css_all_names=[n.removeprefix('arq/') for n in css]
    # imports relativos TS/TSX e JS: limite estático: ignora template strings e resoluções de pacote
    pattern=re.compile(r'''(?:\b(?:from|import)\s*\(?\s*|\brequire\s*\(\s*)["'](\.{1,2}/[^"']+)["']''')
    resolution_exts=['','.ts','.tsx','.js','.mjs','.cjs','.json','.css','/index.ts','/index.tsx','/index.js','/index.mjs']
    missing=[]; checked=0
    for n in sources:
        if not n.endswith(('.ts','.tsx','.js','.mjs','.cjs')) or n.endswith('next-env.d.ts'):continue
        content=read(n)
        for target in pattern.findall(content):
            checked+=1
            dest=posixpath.normpath(posixpath.join(posixpath.dirname(n),target))
            # API TypeScript utiliza imports .js sob NodeNext: o alvo físico é .ts/.tsx.
            remap=[]
            if dest.endswith('.js'): remap=[dest[:-3]+'.ts',dest[:-3]+'.tsx',dest[:-3]+'.mts']
            elif dest.endswith('.mjs'): remap=[dest[:-4]+'.mts',dest[:-4]+'.ts']
            elif dest.endswith('.cjs'): remap=[dest[:-4]+'.cts',dest[:-4]+'.ts']
            if not (any(dest+suf in present for suf in resolution_exts) or any(r in present for r in remap)):
                missing.append({'from':n.removeprefix('arq/'),'import':target,'resolved_as':dest.removeprefix('arq/')})
    # iguais Web / Mobile de forma criptográfica, ignora arquivos de secrets ou backups
    web_sources=[n for n in wsrc if n.endswith(('.ts','.tsx')) and is_safe(n)]
    mobile_sources=[n for n in msrc if n.endswith(('.ts','.tsx')) and is_safe(n)]
    hashes=defaultdict(list)
    for n in web_sources+mobile_sources: hashes[hashlib.sha256(z.read(n)).hexdigest()].append(n)
    cross_app_equal=[[n.removeprefix('arq/') for n in items] for items in hashes.values() if len(items)>1 and any('/web/' in x for x in items) and any('/mobile/' in x for x in items)]
    css_in_components=[]
    for n in wsrc:
        if n.endswith(('.tsx','.ts')) and is_safe(n):
            cs=re.findall(r'''import\s+["'](\.\.?/[^"']+\.css)["']''',read(n))
            css_in_components.extend({'from':n.removeprefix('arq/'),'import':x} for x in cs)
    all_global_css_imports=[x.removeprefix('arq/') for x in cssrefs]
    # tamanho real de arquivos TSX e CSS - exclui builds e .bak
    big_files=sorted([(n.removeprefix('arq/'),len(read(n).splitlines())) for n in sources if n.endswith(('.ts','.tsx','.css')) and (n.startswith('arq/apps/web/src/') or n.startswith('arq/apps/mobile/src/'))],key=lambda x:x[1],reverse=True)[:20]
    envs=[n.removeprefix('arq/') for n in names if re.search(r'/\.env(?:\.[^/]*)?$',n)]
    backups=[n.removeprefix('arq/') for n in names if '.bak' in n or '.backup-' in n]
    files_by_main_group={p: len(under(p)) for p in ['apps/api/src/','apps/api/test/','apps/api/migrations/','apps/web/src/','apps/web/src/components/','apps/web/src/styles/','apps/web/test/','apps/mobile/src/','apps/mobile/src/components/','apps/mobile/app/','packages/']}
    data={
        'source':'arq.zip + pnpm-lock.yaml + pnpm-workspace.yaml + .gitignore',
        'safety':'NENHUM .env lido ou extraído; análise estática sem execução de serviços/banco',
        'zip_sha256':hashlib.sha256(ZIP.read_bytes()).hexdigest(),
        'zip_entries':len(z.infolist()),'zip_files':len(names),'zip_uncompressed_bytes':sum(all_bytes.values()),
        'files_by_group':files_by_main_group,'api_modules':module_names,'tests':tests,
        'package_manifests':manifest,
        'web_global_css_import_count':len(all_global_css_imports),'web_global_css_imports':all_global_css_imports,
        'css_missing_global_imports':css_missing,'css_styles_not_directly_global':styles_not_direct_global,
        'css_imported_in_components':css_in_components,
        'relative_imports_checked':checked,'relative_imports_unresolved_caveat':'Regex: possíveis falsos positivos/negativos com imports dinâmicos, comentários, resolução específica Expo/Next.',
        'relative_imports_unresolved':missing[:100], 'relative_imports_unresolved_total':len(missing),
        'cross_web_mobile_byte_identical':cross_app_equal,
        'largest_frontend_source_files':big_files,
        'env_paths_detected_not_read':envs,'backup_filename_count':len(backups),
        'zip_has_git':any(n.startswith('arq/.git/') for n in names),
        'zip_has_root_package': 'arq/package.json' in present,
        'zip_has_root_workspace': 'arq/pnpm-workspace.yaml' in present,
        'zip_has_root_lockfile': 'arq/pnpm-lock.yaml' in present,
    }
    OUT.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({k:v for k,v in data.items() if k in ['zip_files','files_by_group','tests','web_global_css_import_count','css_missing_global_imports','css_styles_not_directly_global','relative_imports_checked','relative_imports_unresolved_total','relative_imports_unresolved','cross_web_mobile_byte_identical','env_paths_detected_not_read','backup_filename_count','zip_has_git','zip_has_root_package','zip_has_root_workspace','zip_has_root_lockfile']},ensure_ascii=False,indent=2))
