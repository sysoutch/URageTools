# Filer

Scan a local folder to see file sizes, count text lines, and compare the busiest file types. Files are read in the browser.

## Features

- Sort by path, file type, line count, or size.
- Search and group by file type or top-level folder.
- Export the current results to CSV or send the full analysis as JSON through the dashboard.

## Workflow

1. Select a folder to scan.
2. Review the totals and lines by type.
3. Filter or group the results, then use **Export CSV**.

## Notes

The scan skips hidden entries and folders named `node_modules` or `dist`. Text files of 5 MB or larger are included in file and size totals, with their line counts skipped.
