$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "1. Running type check & production build..." -ForegroundColor Cyan
npm run check
if ($LASTEXITCODE -ne 0) { throw "svelte-check failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "vite build failed" }

Write-Host "2. Pushing to GitHub (https://github.com/juthinikhil/swaroop-study-hall)..." -ForegroundColor Cyan
Write-Host "   Make sure the empty repo 'swaroop-study-hall' exists at https://github.com/new" -ForegroundColor Yellow
git push -u origin main

Write-Host "3. Packaging & deploying build to Ubuntu (192.168.31.174)..." -ForegroundColor Cyan
tar -czf swaroop-v4.tar.gz build src static package.json package-lock.json tsconfig.json vite.config.ts
scp swaroop-v4.tar.gz juthi@192.168.31.174:/home/juthi/projects/swaroop-study-hall/
ssh juthi@192.168.31.174 "cd /home/juthi/projects/swaroop-study-hall && tar -xzf swaroop-v4.tar.gz && rm -f swaroop-v4.tar.gz && sudo systemctl restart swaroop-study-hall.service && sleep 2 && systemctl is-active swaroop-study-hall.service"
Remove-Item -Force -ErrorAction SilentlyContinue swaroop-v4.tar.gz

Write-Host "4. Verifying live Ubuntu endpoint..." -ForegroundColor Cyan
curl.exe -s http://192.168.31.174:3100/api/seats | Select-String '"total":135'
Write-Host "Done! Live at http://192.168.31.174:3100" -ForegroundColor Green
