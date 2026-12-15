import sys
expected = 'active,id,user.age,user.name\n,1,30,Ada\ntrue,2,,"Bob, Jr."'.splitlines()
actual = [l.rstrip() for l in sys.stdin.read().splitlines() if l.strip() != '']
assert actual == expected, f'Expected {expected!r}, got {actual!r}'
print('Sample passed.')
