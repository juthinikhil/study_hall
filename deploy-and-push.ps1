$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "1. Running type check & production build..." -ForegroundColor Cyan
npm run check
if ($LASTEXITCODE -ne 0) { throw "svelte-check failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "vite build failed" }

Write-Host "2. Pushing to GitHub (https://github.com/juthinikhil/study_hall)..." -ForegroundColor Cyan
git push -u origin main

Write-Host "3. Packaging & deploying build to Ubuntu (192.168.31.174)..." -ForegroundColor Cyan
tar -czf study-hall-booking.tar.gz build src static package.json package-lock.json tsconfig.json vite.config.ts
scp study-hall-booking.tar.gz juthi@192.168.31.174:/home/juthi/projects/study-hall-booking/
ssh juthi@192.168.31.174 "cd /home/juthi/projects/study-hall-booking && tar -xzf study-hall-booking.tar.gz && rm -f study-hall-booking.tar.gz && sudo systemctl restart study-hall-booking.service && sleep 2 && systemctl is-active study-hall-booking.service"
Remove-Item -Force -ErrorAction SilentlyContinue study-hall-booking.tar.gz

Write-Host "4. Verifying live Ubuntu endpoint..." -ForegroundColor Cyan
curl.exe -s http://192.168.31.174:3100/api/seats | Select-String '"total":135'
Write-Host "Done! Live at http://192.168.31.174:3100" -ForegroundColor Green
