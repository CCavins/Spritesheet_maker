# Netlify Deployment Guide

This guide will help you deploy Sprite Manager to Netlify manually.

## Prerequisites

- A Netlify account (sign up at [netlify.com](https://www.netlify.com))
- Node.js installed locally (for building)
- Git repository (optional, but recommended)

## Manual Deployment Steps

### Option 1: Deploy via Netlify Dashboard (Drag & Drop)

1. **Build the project locally:**
   ```bash
   npm install
   npm run build
   ```

2. **Locate the build output:**
   - After building, you'll find the production files in the `dist` folder

3. **Deploy to Netlify:**
   - Go to [app.netlify.com](https://app.netlify.com)
   - Log in to your account
   - Click "Add new site" → "Deploy manually"
   - Drag and drop the entire `dist` folder onto the deployment area
   - Your site will be live in seconds!

### Option 2: Deploy via Netlify CLI

1. **Install Netlify CLI:**
   ```bash
   npm install -g netlify-cli
   ```

2. **Login to Netlify:**
   ```bash
   netlify login
   ```

3. **Build the project:**
   ```bash
   npm install
   npm run build
   ```

4. **Deploy:**
   ```bash
   netlify deploy --prod
   ```
   - Follow the prompts to link your site or create a new one
   - The CLI will deploy the `dist` folder automatically

### Option 3: Connect Git Repository

1. **Push your code to GitHub/GitLab/Bitbucket**

2. **In Netlify Dashboard:**
   - Click "Add new site" → "Import an existing project"
   - Connect your Git provider
   - Select your repository
   - Netlify will automatically detect the build settings from `netlify.toml`:
     - **Build command:** `npm run build`
     - **Publish directory:** `dist`
   - Click "Deploy site"

3. **Automatic deployments:**
   - Every push to your main branch will trigger a new deployment
   - Pull requests will get preview deployments

## Configuration

The project includes a `netlify.toml` file with the following settings:

- **Build command:** `npm run build`
- **Publish directory:** `dist`
- **SPA redirects:** All routes redirect to `index.html` for client-side routing
- **Node version:** 18

## Environment Variables (Optional)

If you need to set environment variables for the build:

1. Go to Site settings → Environment variables
2. Add any variables needed (e.g., `GEMINI_API_KEY` if you want to set it at build time)

Note: The app currently stores API keys in browser localStorage, so build-time environment variables are optional.

## Troubleshooting

### Build fails
- Ensure Node.js 18+ is installed
- Run `npm install` to install dependencies
- Check that all imports are correct

### 404 errors on routes
- The `netlify.toml` includes SPA redirect rules
- If issues persist, verify the redirect rule is working

### Assets not loading
- Ensure the build completed successfully
- Check that the `dist` folder contains all necessary files
- Verify the base path in `vite.config.ts` if using a subdirectory

## Post-Deployment

After deployment:
1. Your site will have a URL like `https://your-site-name.netlify.app`
2. You can customize the domain in Site settings → Domain management
3. Enable HTTPS (automatic on Netlify)

## Support

For Netlify-specific issues, check the [Netlify documentation](https://docs.netlify.com/).

