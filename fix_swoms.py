import sys

filename = "SWOMS2.0.html"

with open(filename, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# We will apply updates in reverse order of line numbers so that line indices don't shift for earlier replacements!

# 1. Invoice PDF bug fix (Lines 6832-6836)
# Original:
#            invoiceContent.style.position = 'absolute';
#            invoiceContent.style.left = '-9999px';
#            document.body.appendChild(invoiceContent);
#
#            html2canvas(invoiceContent, { scale: 2 }).then(canvas => {

for i in range(6831, 6836):
    if "invoiceContent.style.left = '-9999px';" in lines[i]:
        lines[i] = "            invoiceContent.style.left = '0';\n            invoiceContent.style.top = '0';\n            invoiceContent.style.zIndex = '-9999';\n"
    if "html2canvas(invoiceContent, { scale: 2 }).then(" in lines[i]:
        lines[i] = lines[i].replace("scale: 2 }", "scale: 2, useCORS: true }")


# To safely delete line ranges, we can simply set them to None and then filter them out.
lines_to_delete = set()

# Delete lines 7866 to 7877
for i in range(7865, 7877):
    lines_to_delete.add(i)

# Delete lines 7116 to 7862
for i in range(7116, 7863):
    lines_to_delete.add(i)

# Delete lines 1500 to 1503
for i in range(1499, 1504):
    lines_to_delete.add(i)

# Delete lines 1472 to 1475
for i in range(1471, 1476):
    lines_to_delete.add(i)

# Delete lines 1405 to 1408
for i in range(1404, 1409):
    lines_to_delete.add(i)

# Delete lines 1368 to 1371
for i in range(1367, 1372):
    lines_to_delete.add(i)

# Delete lines 1126 to 1280
for i in range(1125, 1281):
    lines_to_delete.add(i)

new_lines = [line for idx, line in enumerate(lines) if idx not in lines_to_delete]

with open(filename, 'w', encoding='utf-8') as f:
    f.writelines(new_lines)

print("Fix applied successfully.")

