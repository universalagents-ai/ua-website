// How the site advertises its search endpoint to agents (Cloudflare's Search for Agents convention): <meta> tags in
// every HTML page's <head> (src/partials/agent_search.html) and this front matter on every markdown mirror.
export const SEARCH = {
  instructions: 'Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown.',
  endpoint: 'https://universalagents.ai/.well-known/search?q={query}',
  method: 'GET',
  documentation: 'https://developers.cloudflare.com/ai-search/how-to/search-for-agents/',
};
export const FRONT = `---\nagent:\n${Object.entries(SEARCH).map(([k, v]) => `  ${k}: "${v}"`).join('\n')}\n---\n\n`;
export const withFront = text => FRONT + text.replace(/^---\n[\s\S]*?\n---\n+/, '');
export const metaTags = () => Object.entries(SEARCH).map(([k, v]) => `  <meta name="agent:${k}" content="${v}">`).join('\n');
