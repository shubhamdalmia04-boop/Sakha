<#
  Sends a new mail item via Outlook COM automation.
  Outputs {ok:true, data:{to,subject}} or {ok:false, error} as compact JSON on stdout.
#>
param(
  [Parameter(Mandatory = $true)][string]$To,
  [Parameter(Mandatory = $true)][string]$Subject,
  [Parameter(Mandatory = $true)][string]$Body
)

[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

try {
  $outlook = New-Object -ComObject Outlook.Application
  $mail = $outlook.CreateItem(0)  # olMailItem
  $mail.To = $To
  $mail.Subject = $Subject
  $mail.Body = $Body
  $mail.Send()

  @{ ok = $true; data = @{ to = $To; subject = $Subject } } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
