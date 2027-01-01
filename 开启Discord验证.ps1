# 一键写入 Discord OAuth 环境变量并激活线上验证
# 说明：你的 Client Secret 只在本机命令行直接加密传给 Cloudflare，不会保存在本地文件或聊天记录中。
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$redirectUrl = 'https://bs2-destiny-wiki.pages.dev/api/auth/discord/callback'
try { Set-Clipboard -Value $redirectUrl } catch {}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  黑魂2 命定百科 · Discord 群成员验证 一键配置向导" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "已自动复制回调地址到剪贴板：" -ForegroundColor Green
Write-Host "  $redirectUrl" -ForegroundColor Yellow
Write-Host ""
Write-Host "如果你还没建 Discord 应用，按回车自动打开 Discord 开发者后台：" -ForegroundColor White
$open = Read-Host "输入 y 打开浏览器，直接回车跳过"
if ($open -match '^[yY]') {
  Start-Process "https://discord.com/developers/applications"
}

Write-Host ""
Write-Host "请在 Discord Developer Portal -> 你的应用 -> OAuth2 页面：" -ForegroundColor Gray
Write-Host "  1) 在 Redirects 里粘贴上面的回调地址并点 Save Changes" -ForegroundColor Gray
Write-Host "  2) 复制 Client ID 和 Client Secret" -ForegroundColor Gray
Write-Host "  3) 在 Discord 里右键你的服务器图标 -> 复制服务器 ID（需在设置->高级里开开发者模式）" -ForegroundColor Gray
Write-Host ""

$clientId = (Read-Host "1/4 请输入 DISCORD_CLIENT_ID（纯数字）").Trim()
if (-not $clientId) { throw "DISCORD_CLIENT_ID 不能为空" }

$secSecure = Read-Host "2/4 请输入 DISCORD_CLIENT_SECRET（输入时隐藏显示）" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secSecure)
try {
  $clientSecret = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim()
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if (-not $clientSecret) { throw "DISCORD_CLIENT_SECRET 不能为空" }

$guildId = (Read-Host "3/4 请输入 DISCORD_GUILD_ID（服务器ID，多个用英文逗号隔开）").Trim()
if (-not $guildId) { throw "DISCORD_GUILD_ID 不能为空" }

$guildName = (Read-Host "4/4 可选：群名称（用于页面提示，直接回车跳过）").Trim()

Write-Host ""
Write-Host "正在加密写入 Cloudflare Pages..." -ForegroundColor Cyan
$clientId | npx wrangler pages secret put DISCORD_CLIENT_ID --project-name=bs2-destiny-wiki
$clientSecret | npx wrangler pages secret put DISCORD_CLIENT_SECRET --project-name=bs2-destiny-wiki
$guildId | npx wrangler pages secret put DISCORD_GUILD_ID --project-name=bs2-destiny-wiki
if ($guildName) {
  $guildName | npx wrangler pages secret put DISCORD_GUILD_NAME --project-name=bs2-destiny-wiki
}

Write-Host ""
Write-Host "正在触发重新部署以激活配置..." -ForegroundColor Cyan
npx wrangler pages deploy public --project-name=bs2-destiny-wiki --branch=main --commit-dirty=true

Write-Host ""
Write-Host "正在核验线上状态..." -ForegroundColor Cyan
$health = Invoke-RestMethod -Uri "https://bs2-destiny-wiki.pages.dev/api/health"
Write-Host ("discord_auth_configured = " + $health.discord_auth_configured) -ForegroundColor Green
if ($health.discord_auth_configured -eq $true) {
  Write-Host "✓ 完成！Discord 指定群成员验证已正式生效！" -ForegroundColor Green
} else {
  Write-Host "⚠ 刚部署完可能需要等待 10~30 秒生效，稍后刷新页面即可。" -ForegroundColor Yellow
}
Write-Host ""
Read-Host "按回车键退出"
