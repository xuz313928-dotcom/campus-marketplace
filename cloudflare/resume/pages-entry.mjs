// Cloudflare Pages advanced mode. Keep the original URL for same-origin checks.
export default {
  fetch(request, env) {
    return env.RESUME.fetch(request)
  }
}
