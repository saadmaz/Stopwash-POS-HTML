
import sys

def check_syntax(file_path):
    with open(file_path, 'r') as f:
        content = f.read()
    
    # Extract script block
    import re
    scripts = re.findall(r'<script type="module">(.*?)</script>', content, re.DOTALL)
    
    if not scripts:
        print("No module script found")
        return

    for i, script in enumerate(scripts):
        print(f"Checking script {i}...")
        # Since we can't easily run JS syntax check here without node, 
        # let's do a simple bracket count.
        stack = []
        lines = script.split('\n')
        for line_num, line in enumerate(lines):
            for char_pos, char in enumerate(line):
                if char in '{[(':
                    stack.append((char, line_num + 1, char_pos + 1))
                elif char in '}])':
                    if not stack:
                        print(f"Extra closing {char} at line {line_num + 1}, col {char_pos + 1}")
                    else:
                        opening, op_line, op_col = stack.pop()
                        if (char == '}' and opening != '{') or \
                           (char == ']' and opening != '[') or \
                           (char == ')' and opening != '('):
                            print(f"Mismatched {char} at line {line_num + 1}, col {char_pos + 1} (opened with {opening} at line {op_line}, col {op_col})")
        
        for char, line_num, char_pos in stack:
            print(f"Unclosed {char} opened at line {line_num}, col {char_pos}")

check_syntax('/Users/thalalizzath/Downloads/Stopwash System/SWOMS2.5.html')
