import { Prism } from 'prism-react-renderer'

/**
 * prism-react-renderer 只内置了常见语言。模型经常把代码标成 vue、react、bash、java，
 * 这些名字对不上时整段会变成纯文本。这里补上别名，并给缺失的语言挂一份可用的语法。
 */
const ALIASES: Record<string, string> = {
  htm: 'markup',
  xhtml: 'markup',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  vue: 'vue',
  vue2: 'vue',
  vue3: 'vue',
  'vue-html': 'vue',
  svelte: 'markup',
  angular: 'markup',
  react: 'jsx',
  reactjs: 'jsx',
  'react-jsx': 'jsx',
  javascriptreact: 'jsx',
  'react-tsx': 'tsx',
  typescriptreact: 'tsx',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  py: 'python',
  yml: 'yaml',
  md: 'markdown',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  shellscript: 'bash',
  ps1: 'powershell',
  ps: 'powershell',
  pwsh: 'powershell',
  scss: 'css',
  sass: 'css',
  less: 'css',
  stylus: 'css',
  styl: 'css',
  'c++': 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  h: 'c',
  'c#': 'csharp',
  cs: 'csharp',
  'objective-c': 'objectivec',
  objc: 'objectivec',
  m: 'objectivec',
  kt: 'kotlin',
  kts: 'kotlin',
  rs: 'rust',
  golang: 'go',
  rb: 'ruby',
  php: 'php',
  java: 'java',
  dart: 'dart',
  lua: 'lua',
  pl: 'perl',
  scala: 'scala',
  groovy: 'groovy',
  gradle: 'groovy',
  jsonc: 'json',
  json5: 'json',
  gql: 'graphql',
  mysql: 'sql',
  pgsql: 'sql',
  postgresql: 'sql',
  dockerfile: 'docker',
  docker: 'docker',
  proto: 'protobuf',
  protobuf: 'protobuf',
  makefile: 'makefile',
  make: 'makefile',
  nginx: 'nginx',
  ini: 'ini',
  env: 'ini',
  toml: 'toml',
  diff: 'diff',
  patch: 'diff',
  coffee: 'coffeescript'
}

const PLAIN = new Set(['plain', 'plaintext', 'text', 'txt', ''])

type GrammarBag = Record<string, unknown> & {
  extend(id: string, redef: Record<string, unknown>): Record<string, unknown>
  insertBefore(
    inside: string,
    before: string,
    insert: Record<string, unknown>
  ): Record<string, unknown>
}

let ready = false

function grammars(): GrammarBag {
  return Prism.languages as GrammarBag
}

function clikeFamily(name: string, keywords: string) {
  const bag = grammars()
  if (bag[name]) return
  bag[name] = bag.extend('clike', {
    keyword: new RegExp(`\\b(?:${keywords})\\b`)
  })
}

function registerLanguages() {
  if (ready) return
  ready = true
  const bag = grammars()

  if (!bag.vue) {
    bag.vue = bag.extend('markup', {})
    bag.insertBefore('vue', 'tag', {
      interpolation: {
        pattern: /\{\{[\s\S]*?\}\}/,
        inside: {
          punctuation: /^\{\{|\}\}$/,
          rest: bag.javascript
        }
      },
      'script-ts': {
        pattern:
          /(<script\b[^>]*\blang\s*=\s*(?:"|')(?:ts|tsx|typescript)(?:"|')[^>]*>)[\s\S]*?(?=<\/script>|$)/i,
        lookbehind: true,
        greedy: true,
        inside: bag.typescript || bag.javascript
      },
      script: {
        pattern: /(<script\b[^>]*>)[\s\S]*?(?=<\/script>|$)/i,
        lookbehind: true,
        greedy: true,
        inside: bag.javascript
      },
      style: {
        pattern: /(<style\b[^>]*>)[\s\S]*?(?=<\/style>|$)/i,
        lookbehind: true,
        greedy: true,
        inside: bag.css
      }
    })
  }

  if (!bag.bash) {
    bag.bash = {
      comment: { pattern: /(^|[^\\])#.*/, lookbehind: true, greedy: true },
      string: { pattern: /(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1/, greedy: true },
      variable: /\$\{[^}]+\}|\$[A-Za-z_][\w]*|\$[0-9#?$!*@-]/,
      function: /\b[\w.-]+(?=\s*\()/,
      keyword:
        /\b(?:if|then|else|elif|fi|for|while|do|done|case|esac|in|function|return|exit|echo|export|local|readonly|source|alias|set|unset)\b/,
      operator: /&&|\|\||[|&;<>]=?/,
      punctuation: /[{}[\];(),]/
    }
  }

  if (!bag.powershell) {
    bag.powershell = {
      comment: { pattern: /(^|[^`])#.*|(^|[^`])<#[\s\S]*?#>/, lookbehind: true },
      string: { pattern: /"(?:`[\s\S]|[^`"])*"|'(?:''|[^'])*'/, greedy: true },
      variable: /\$[\w:]+/,
      keyword:
        /\b(?:function|if|else|elseif|foreach|for|while|do|until|switch|return|param|begin|process|end|try|catch|finally|throw|class|filter)\b/i,
      function: /\b[\w-]+(?=\s*\()/,
      operator: /-(?:eq|ne|gt|lt|ge|le|like|match|and|or|not)\b|=>|::/i,
      punctuation: /[{}[\];(),.]/
    }
  }

  clikeFamily(
    'java',
    'abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|if|implements|import|instanceof|int|interface|long|native|new|null|package|private|protected|public|return|short|static|super|switch|synchronized|this|throw|throws|transient|try|void|volatile|while|var|yield|record|sealed|permits|true|false'
  )
  clikeFamily(
    'csharp',
    'abstract|as|base|bool|break|byte|case|catch|char|checked|class|const|continue|decimal|default|delegate|do|double|else|enum|event|explicit|extern|false|finally|fixed|float|for|foreach|goto|if|implicit|in|int|interface|internal|is|lock|long|namespace|new|null|object|operator|out|override|params|private|protected|public|readonly|ref|return|sbyte|sealed|short|sizeof|stackalloc|static|string|struct|switch|this|throw|true|try|typeof|uint|ulong|unchecked|unsafe|ushort|using|var|virtual|void|volatile|while|yield|record|init|required|async|await'
  )
  clikeFamily(
    'php',
    'abstract|and|array|as|break|case|catch|clone|const|continue|declare|default|die|do|echo|else|elseif|empty|endfor|endforeach|endif|endswitch|endwhile|exit|extends|final|finally|fn|for|foreach|function|global|if|implements|include|include_once|instanceof|interface|isset|list|match|namespace|new|or|print|private|protected|public|readonly|require|require_once|return|static|switch|throw|trait|try|unset|use|var|while|xor|yield|true|false|null'
  )
  clikeFamily(
    'dart',
    'abstract|as|assert|async|await|break|case|catch|class|const|continue|default|deferred|do|else|enum|export|extends|extension|external|factory|false|final|finally|for|Function|get|hide|if|implements|import|in|interface|is|late|library|mixin|new|null|of|on|operator|part|required|rethrow|return|set|show|static|super|switch|sync|this|throw|true|try|typedef|var|void|while|with|yield'
  )
  clikeFamily(
    'scala',
    'abstract|case|catch|class|def|do|else|extends|false|final|finally|for|forSome|if|implicit|import|lazy|match|new|null|object|override|package|private|protected|return|sealed|super|this|throw|trait|true|try|type|val|var|while|with|yield'
  )

  if (!bag.ruby) {
    bag.ruby = {
      comment: /#.*|^=begin[\s\S]*?^=end/m,
      string: { pattern: /("|')(?:\\[\s\S]|(?!\1)[^\\])*\1/, greedy: true },
      symbol: /:(?::)?[A-Za-z_]\w*[?!]?/,
      keyword:
        /\b(?:alias|and|begin|break|case|class|def|do|else|elsif|end|ensure|false|for|if|in|module|next|nil|not|or|redo|rescue|retry|return|self|super|then|true|undef|unless|until|when|while|yield)\b/,
      variable: /@[@\w]*|\$\w+/,
      number: /\b\d+(?:\.\d+)?\b/,
      operator: /=>|::|&&|\|\||[!=]=|<<|>>|[+\-*/%]=?|[<>]=?|[?:]/,
      punctuation: /[{}[\];(),.]/
    }
  }

  if (!bag.lua) {
    bag.lua = {
      comment: /--\[\[[\s\S]*?\]\]|--.*/,
      string: { pattern: /(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1|\[(=*)\[[\s\S]*?\]\2\]/, greedy: true },
      keyword:
        /\b(?:and|break|do|else|elseif|end|false|for|function|goto|if|in|local|nil|not|or|repeat|return|then|true|until|while)\b/,
      function: /\b[A-Za-z_]\w*(?=\s*\()/,
      number: /\b\d+(?:\.\d+)?\b/,
      operator: /\.\.|<=|>=|==|~=|&&|\|\||[+\-*/%^=<>#]/,
      punctuation: /[{}[\];(),.:]/
    }
  }

  if (!bag.perl) {
    bag.perl = {
      comment: /#.*/,
      string: { pattern: /(["'`])(?:\\[\s\S]|(?!\1)[^\\])*\1/, greedy: true },
      variable: /[$@%]\w+/,
      keyword:
        /\b(?:if|elsif|else|unless|while|until|for|foreach|do|sub|my|our|local|return|package|use|require|next|last|redo|goto|die|warn|print|say|and|or|not|eq|ne|lt|gt|le|ge)\b/,
      number: /\b\d+(?:\.\d+)?\b/,
      operator: /=>|->|::|&&|\|\||[!=]=|[<>]=?/,
      punctuation: /[{}[\];(),]/
    }
  }

  if (!bag.docker) {
    bag.docker = {
      comment: /#.*/,
      keyword:
        /^\s*(?:FROM|RUN|CMD|LABEL|MAINTAINER|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL)\b/m,
      string: { pattern: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/, greedy: true },
      punctuation: /[{}[\],]/
    }
  }

  if (!bag.diff) {
    bag.diff = {
      coord: { pattern: /^(?:@@|diff |index |---|\+\+\+).*/m, alias: 'punctuation' },
      deleted: /^-.*/m,
      inserted: /^\+.*/m
    }
  }

  if (!bag.ini) {
    bag.ini = {
      comment: /[;#].*/,
      section: { pattern: /^\s*\[[^\]]+\]/m, alias: 'class-name' },
      attr: { pattern: /^\s*[\w.-]+(?=\s*=)/m, alias: 'attr-name' },
      string: { pattern: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/, greedy: true },
      punctuation: /=/
    }
  }

  if (!bag.toml) bag.toml = bag.ini

  if (!bag.protobuf) {
    bag.protobuf = bag.extend('clike', {
      keyword:
        /\b(?:syntax|package|import|option|message|enum|service|rpc|returns|repeated|optional|required|oneof|map|reserved|extend|extensions|to|true|false|stream)\b/
    })
  }

  if (!bag.makefile) {
    bag.makefile = {
      comment: /#.*/,
      target: { pattern: /^[^\s:#][^:#]*:/m, alias: 'function' },
      variable: /\$\([^)]+\)|\$[@%<?^+*]|\$\$/,
      keyword: /\b(?:ifeq|ifneq|ifdef|ifndef|else|endif|include|define|endef|export|unexport|override|vpath)\b/,
      string: { pattern: /(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1/, greedy: true },
      punctuation: /[:?=]/
    }
  }

  if (!bag.nginx) {
    bag.nginx = {
      comment: /#.*/,
      string: { pattern: /(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1/, greedy: true },
      keyword:
        /\b(?:server|location|http|events|upstream|if|return|rewrite|proxy_pass|listen|server_name|root|index|include|deny|allow|set|add_header|try_files|error_page|gzip|ssl_certificate|ssl_certificate_key)\b/,
      number: /\b\d+\b/,
      punctuation: /[{};]/
    }
  }

  if (bag.php) {
    bag.insertBefore('php', 'keyword', {
      php: { pattern: /<\?(?:php|=)?|\?>/, alias: 'keyword' },
      variable: /\$\w+/
    })
  }
}

/** 把模型标的语言名换成 Prism 真正认识的名字；认不出就返回 null，按纯文本展示 */
export function normalizeLanguage(language: string): string | null {
  registerLanguages()
  const key = language.trim().toLowerCase()
  if (PLAIN.has(key)) return null
  const mapped = ALIASES[key] || key
  return grammars()[mapped] ? mapped : null
}
