# Quick Deployment Checklist

## Before Deploying

- [ ] Run `npm install` to ensure all dependencies are installed
- [ ] Run `npm run build` locally to verify the build works
- [ ] Check that the `dist` folder is generated successfully
- [ ] Test the built version locally with `npm run preview`

## Deployment Options

### Quick Deploy (Drag & Drop)
1. Build: `npm run build`
2. Go to [app.netlify.com](https://app.netlify.com)
3. Drag and drop the `dist` folder

### CLI Deploy
```bash
npm install -g netlify-cli
netlify login
npm run build
netlify deploy --prod
```

### Git Integration
1. Push code to GitHub/GitLab/Bitbucket
2. Connect repository in Netlify dashboard
3. Netlify will auto-detect settings from `netlify.toml`

## Configuration Files

- ✅ `netlify.toml` - Netlify build configuration
- ✅ `package.json` - Contains build script
- ✅ `vite.config.ts` - Vite build configuration

## Build Output

- **Directory:** `dist/`
- **Build Command:** `npm run build`
- **Node Version:** 18 (configured in netlify.toml)

## Important Notes

- The app uses IndexedDB for caching (browser storage)
- API keys are stored in browser localStorage (client-side only)
- No server-side environment variables required
- SPA routing is handled by redirect rules in `netlify.toml`

