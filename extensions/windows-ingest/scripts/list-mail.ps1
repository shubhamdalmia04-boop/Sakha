<#
  Lists the most recent Outlook inbox messages via COM automation.
  Outputs {ok:true, data:[{entryId,from,subject,body,receivedIso}]} or {ok:false, error} as
  compact JSON on stdout.
#>
param(
  [Parameter(Mandatory = $true)][int]$Limit
)

[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

function ToLocalIso([DateTime]$dt) {
  $offset = [System.TimeZoneInfo]::Local.GetUtcOffset($dt)
  $sign = if ($offset.Ticks -ge 0) { "+" } else { "-" }
  $abs = $offset.Duration()
  "{0:yyyy-MM-ddTHH:mm:ss}{1}{2:00}:{3:00}" -f $dt, $sign, $abs.Hours, $abs.Minutes
}

try {
  $outlook = New-Object -ComObject Outlook.Application
  $ns = $outlook.GetNamespace("MAPI")
  $inbox = $ns.GetDefaultFolder(6)  # olFolderInbox

  $items = $inbox.Items
  $items.Sort("[ReceivedTime]", $true)  # descending, most recent first

  $results = New-Object System.Collections.ArrayList
  $count = 0
  foreach ($item in $items) {
    if ($count -ge $Limit) { break }
    # MailItem class = 43 (olMail); skip meeting requests/receipts/other item types mixed
    # into the same folder view.
    if ($item.Class -ne 43) { continue }
    $body = $item.Body
    if ($body.Length -gt 2000) { $body = $body.Substring(0, 2000) }
    [void]$results.Add([PSCustomObject]@{
      entryId     = $item.EntryID
      from        = $item.SenderName
      subject     = $item.Subject
      body        = $body
      receivedIso = ToLocalIso $item.ReceivedTime
    })
    $count++
  }

  @{ ok = $true; data = @($results) } | ConvertTo-Json -Depth 6 -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
