<#
  Creates a new Outlook calendar appointment via COM automation.
  Outputs {ok:true, data:{calendar,title,start,end}} or {ok:false, error} as compact JSON
  on stdout - the only channel automation-helper.ts reads.
#>
param(
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$StartIso,
  [Parameter(Mandatory = $true)][string]$EndIso,
  [string]$CalendarName = "",
  [string]$Location = ""
)

[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

try {
  $outlook = New-Object -ComObject Outlook.Application
  $ns = $outlook.GetNamespace("MAPI")
  $defaultCal = $ns.GetDefaultFolder(9)  # olFolderCalendar

  $targetCal = $defaultCal
  if ($CalendarName) {
    foreach ($folder in $defaultCal.Parent.Folders) {
      if ($folder.DefaultItemType -eq 1 -and $folder.Name -eq $CalendarName) {
        $targetCal = $folder
        break
      }
    }
  }

  $item = $outlook.CreateItem(1)  # olAppointmentItem
  $item.Subject = $Title
  $item.Start = [DateTime]::Parse($StartIso)
  $item.End = [DateTime]::Parse($EndIso)
  if ($Location) { $item.Location = $Location }
  # Save before Move: an unsaved appointment item has no stable EntryID for Move to target
  # reliably across Outlook versions, so it lands in the default calendar first, then gets
  # relocated only if a different named calendar was actually requested and found.
  $item.Save()
  if ($targetCal.EntryID -ne $defaultCal.EntryID) {
    $item.Move($targetCal) | Out-Null
  }

  @{
    ok   = $true
    data = @{ calendar = $targetCal.Name; title = $Title; start = $StartIso; end = $EndIso }
  } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
