<#
  Lists Outlook calendar events between now and now+Days, via COM automation.
  Outputs {ok:true, data:[{calendar,title,start,end,location}]} or {ok:false, error} as
  compact JSON on stdout - the only channel automation-helper.ts reads. Never write anything
  else to stdout.
#>
param(
  [Parameter(Mandatory = $true)][int]$Days
)

[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

# Mirrors calendar-macos's toLocalIso: an explicit local UTC offset instead of a bare
# local-looking string or a "Z"-suffixed UTC string, so the small model reading the tool
# result never has to (mis)guess which timezone the digits are already in.
function ToLocalIso([DateTime]$dt) {
  $offset = [System.TimeZoneInfo]::Local.GetUtcOffset($dt)
  $sign = if ($offset.Ticks -ge 0) { "+" } else { "-" }
  $abs = $offset.Duration()
  "{0:yyyy-MM-ddTHH:mm:ss}{1}{2:00}:{3:00}" -f $dt, $sign, $abs.Hours, $abs.Minutes
}

try {
  $outlook = New-Object -ComObject Outlook.Application
  $ns = $outlook.GetNamespace("MAPI")
  $now = Get-Date
  $end = $now.AddDays($Days)

  # olFolderCalendar = 9. Also walk sibling folders of the same DefaultItemType (1 =
  # olAppointmentItem) under the same parent, so additional named calendars (e.g. a
  # shared or secondary calendar) are included too, matching calendar-macos's behavior
  # of listing every calendar the user has, not just one.
  $defaultCal = $ns.GetDefaultFolder(9)
  $calendars = New-Object System.Collections.ArrayList
  [void]$calendars.Add($defaultCal)
  foreach ($folder in $defaultCal.Parent.Folders) {
    if ($folder.DefaultItemType -eq 1 -and $folder.EntryID -ne $defaultCal.EntryID) {
      [void]$calendars.Add($folder)
    }
  }

  $results = New-Object System.Collections.ArrayList
  foreach ($cal in $calendars) {
    try {
      $items = $cal.Items
      $items.IncludeRecurrences = $true
      $items.Sort("[Start]")
      $filter = "[Start] >= '{0}' AND [Start] <= '{1}'" -f $now.ToString("g"), $end.ToString("g")
      $matches = $items.Restrict($filter)
      foreach ($item in $matches) {
        [void]$results.Add([PSCustomObject]@{
          calendar = $cal.Name
          title    = $item.Subject
          start    = ToLocalIso $item.Start
          end      = ToLocalIso $item.End
          location = $(if ($item.Location) { $item.Location } else { $null })
        })
      }
    } catch {
      # One malformed/inaccessible calendar folder should not fail the whole request -
      # skip it and keep collecting from the rest, mirroring calendar-macos's per-calendar
      # try/catch in its JXA listEvents().
      continue
    }
  }

  @{ ok = $true; data = @($results) } | ConvertTo-Json -Depth 6 -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
