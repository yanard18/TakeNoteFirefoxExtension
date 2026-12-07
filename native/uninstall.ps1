# Unregisters the helper. Your saved notes and images are not touched.
Remove-Item 'HKCU:\Software\Mozilla\NativeMessagingHosts\takenote' -ErrorAction SilentlyContinue
Remove-Item (Join-Path $PSScriptRoot 'host.bat'), (Join-Path $PSScriptRoot 'takenote.json') -ErrorAction SilentlyContinue
Write-Host 'Helper unregistered.'
