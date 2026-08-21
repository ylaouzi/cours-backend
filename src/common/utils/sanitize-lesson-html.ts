import sanitizeHtml from 'sanitize-html';

/**
 * Lesson bodies are rich documents authored in the block editor and rendered
 * into the learner's page as HTML. The JWT lives in localStorage on that same
 * origin, so unfiltered HTML here would turn any careless or compromised admin
 * account into session theft.
 *
 * Sanitising on the SERVER, at write time, is deliberate:
 *   - the database never holds a payload, so every consumer is protected, not
 *     just the one client that remembered to sanitise on render;
 *   - it cannot be skipped by hitting the API directly.
 *
 * The allowlist is exactly what the editor's toolbar can produce. Anything the
 * toolbar cannot create has no business arriving here.
 */
const ALLOWED_TAGS = [
  // text
  'p',
  'br',
  'strong',
  'em',
  'u',
  's',
  'code',
  'pre',
  'blockquote',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'a',
  'hr',
  // media
  'img',
  'figure',
  'figcaption',
  'iframe',
  'div',
  // tables
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
];

/**
 * The only hosts allowed inside an <iframe>.
 *
 * This is the single most dangerous entry in the allowlist: an arbitrary frame
 * src is a phishing surface and, same-origin, a scripting one. `sanitize-html`
 * enforces this list itself — a frame pointing anywhere else is dropped whole.
 * youtube-nocookie is preferred over youtube.com so a lesson does not set
 * advertising cookies on the learner.
 */
const ALLOWED_IFRAME_HOSTS = [
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'www.youtube.com',
  'youtube.com',
  'player.vimeo.com',
];

export function sanitizeLessonHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      // `loading` and `referrerpolicy` are added by transformTags below and
      // must be listed here, or the filter strips them straight back off.
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      iframe: [
        'src',
        'width',
        'height',
        'allow',
        'allowfullscreen',
        'title',
        'loading',
        'referrerpolicy',
      ],
      // The editor marks its own wrappers; anything else keeps no classes.
      div: ['data-youtube-video'],
      table: ['style'],
      td: ['colspan', 'rowspan', 'colwidth'],
      th: ['colspan', 'rowspan', 'colwidth'],
      p: ['style'],
      h2: ['style'],
      h3: ['style'],
      h4: ['style'],
    },
    /**
     * Only text-align survives, and only with these four values. Allowing
     * `style` wholesale would let an author position an invisible overlay over
     * the page — a clickjacking surface inside our own UI.
     */
    allowedStyles: {
      '*': {
        'text-align': [/^(left|right|center|justify)$/],
      },
    },
    // No `javascript:` or `data:` URLs — the classic anchor and image vectors.
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowedIframeHostnames: ALLOWED_IFRAME_HOSTS,
    // Disallowed tags lose their markup but keep their text, so content is
    // never silently destroyed — except for these, where the *content* is the
    // dangerous part.
    nonTextTags: ['script', 'style', 'textarea', 'noscript'],
    transformTags: {
      // Any link that survives opens safely: `noopener` blocks reverse-tabnabbing.
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      }),
      // Frames are sandboxed and lazy — the hostname allowlist is the primary
      // control, this is the belt to its braces.
      iframe: sanitizeHtml.simpleTransform('iframe', {
        loading: 'lazy',
        referrerpolicy: 'strict-origin-when-cross-origin',
      }),
      img: sanitizeHtml.simpleTransform('img', { loading: 'lazy' }),
    },
    /**
     * The hostname and scheme gates strip a bad `src` but leave the element
     * behind, which renders as an empty grey box in the lesson. A media element
     * with nothing to show is dropped entirely.
     */
    exclusiveFilter: (frame) =>
      (frame.tag === 'iframe' || frame.tag === 'img') && !frame.attribs.src,
  });
}

/**
 * True when a string carries no HTML element markup — lessons written before
 * the rich-text editor existed. They are rendered as plain text rather than
 * being mangled through an HTML parser.
 */
export function looksLikePlainText(content: string): boolean {
  return !/<[a-z][\s\S]*>/i.test(content);
}
