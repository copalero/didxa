<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="/atom:feed/atom:title"/> — Atom Feed</title>
        <style>
          body {
            margin: 0;
            padding: 2.5rem 1.25rem;
            background: #0e0a0d;
            color: #f4eee4;
            font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            line-height: 1.65;
          }
          .wrap { max-width: 44rem; margin: 0 auto; }
          h1, h2 { font-family: "Iowan Old Style", Palatino, Georgia, serif; font-weight: 500; }
          .notice {
            padding: 1rem 1.25rem;
            border-radius: 12px;
            border: 1px solid rgba(217, 164, 56, 0.3);
            background: rgba(26, 19, 24, 0.75);
            color: #c8bcb0;
            font-size: 0.92rem;
            margin-bottom: 2rem;
          }
          .entry {
            padding: 1.25rem 0;
            border-top: 1px solid rgba(217, 164, 56, 0.2);
          }
          a { color: #f2c94c; }
          .meta { font-size: 0.8rem; color: #b8aca0; }
        </style>
      </head>
      <body>
        <div class="wrap">
          <h1><xsl:value-of select="/atom:feed/atom:title"/> — Atom Feed</h1>
          <div class="notice">
            <strong>This is an Atom web feed.</strong> Copy the URL from your browser's address bar and paste it into any RSS/Atom reader (such as NetNewsWire, Feedly, Inoreader, or Miniflux) to follow new writings with no algorithms.
            <br/><a href="/">← Return to Quiet Sanctuary</a>
          </div>
          <xsl:for-each select="/atom:feed/atom:entry">
            <div class="entry">
              <h2>
                <a>
                  <xsl:attribute name="href"><xsl:value-of select="atom:link/@href"/></xsl:attribute>
                  <xsl:value-of select="atom:title"/>
                </a>
              </h2>
              <div class="meta"><xsl:value-of select="substring(atom:updated, 1, 10)"/></div>
              <p><xsl:value-of select="atom:summary"/></p>
            </div>
          </xsl:for-each>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
