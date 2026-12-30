const htmlPages = [
  'apistore', 'briefing', 'codex', 'csv-manager', 'docs', 'kanban', 'learn',
  'linear', 'network', 'newsletter', 'portfolio', 'privacy', 'sign-in',
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  trailingSlash: false,
  serverExternalPackages: ['@modelcontextprotocol/sdk', '@clerk/backend', 'zod'],
  outputFileTracingIncludes: {
    '/api/mcp': ['./data/codex/**/*', './lib/**/*'],
    '/api/health': ['./data/codex/**/*', './lib/**/*'],
    '/app/api/health/route': ['./data/codex/**/*', './lib/**/*'],
    '/api/videos': ['./data/video-feed.json', './lib/**/*'],
    '/api/development-board': ['./data/codex/**/*', './lib/**/*'],
    '/api/studio': ['./lib/**/*', './packages/satcom-gemini/**/*', './data/video-feed.json'],
    '/api/creator-upload': ['./lib/**/*'],
  },
  async headers() {
    const noIndex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    const videoCsp = {
      key: 'Content-Security-Policy',
      value: "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://res.cloudinary.com; media-src 'self' blob: https://res.cloudinary.com; connect-src 'self' https://api.cloudinary.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    };
    return [
      { source: '/video/studio', headers: [...noIndex, videoCsp, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/video/creator-upload', headers: [...noIndex, videoCsp, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/video/upload', headers: [...noIndex, videoCsp, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/video/upload/:token*', headers: [...noIndex, videoCsp, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/video/submit', headers: [...noIndex, videoCsp, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/codex', headers: noIndex },
      { source: '/kanban', headers: noIndex },
      { source: '/data/codex/:path*', headers: noIndex },
    ];
  },
  async redirects() {
    return [
      {
        source: '/',
        has: [{ type: 'host', value: 'subscribe.thevillager.today' }],
        destination: '/subscribe-villager/',
        permanent: false,
      },
      { source: '/data/video-feed.json', destination: '/api/videos', permanent: false },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/mcp', destination: '/api/mcp' },
      ],
      afterFiles: [
        { source: '/apikeys', destination: '/apistore.html' },
        { source: '/video', destination: '/video/index.html' },
        { source: '/video/studio', destination: '/video/studio.html' },
        { source: '/video/desk', destination: '/video/desk.html' },
        { source: '/video/embed', destination: '/video/embed.html' },
        { source: '/video/upload', destination: '/video/creator-upload.html' },
        { source: '/video/upload/:token', destination: '/video/creator-upload.html' },
        { source: '/video/submit', destination: '/video/creator-upload.html' },
        { source: '/', destination: '/index.html' },
        { source: '/subscribe-villager', destination: '/subscribe-villager/index.html' },
        { source: '/subscribe-villager/', destination: '/subscribe-villager/index.html' },
        { source: '/briefings/:date', destination: '/briefings/:date.html' },
        { source: '/thevillager-publisher-inducted-campaign-kit', destination: '/thevillager-publisher-inducted-campaign-kit/index.html' },
        { source: '/thevillager-publisher-inducted-campaign-kit/awards', destination: '/thevillager-publisher-inducted-campaign-kit/awards/index.html' },
        ...htmlPages.map(page => ({ source: `/${page}`, destination: `/${page}.html` })),
      ],
    };
  },
};

export default nextConfig;
