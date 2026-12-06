import type { ProjectNode } from '../types/project'

export const STARTER_PROJECT: ProjectNode[] = [
  {
    id: 'folder-root',
    parentId: null,
    name: 'collab-project',
    type: 'folder',
  },
  {
    id: 'folder-src',
    parentId: 'folder-root',
    name: 'src',
    type: 'folder',
  },
  {
    id: 'file-main',
    parentId: 'folder-src',
    name: 'main.py',
    type: 'file',
    language: 'python',
    content: `def greet(name):
    return f"Hello, {name}!"

message = greet("developer")
print(message)
print("Python is running in your browser.")`,
  },
  {
    id: 'file-calculations',
    parentId: 'folder-src',
    name: 'calculations.py',
    type: 'file',
    language: 'python',
    content: `def total_numbers(numbers):
    return sum(numbers)


def average_numbers(numbers):
    return total_numbers(numbers) / len(numbers)


numbers = [4, 8, 15, 16, 23, 42]


if __name__ == "__main__":
    print(f"Total: {total_numbers(numbers)}")
      print(f"Average: {average_numbers(numbers):.2f}")`,
  },
  {
    id: 'file-hello-javascript',
    parentId: 'folder-src',
    name: 'hello.js',
    type: 'file',
    language: 'javascript',
    content: `const teammates = ['Ada', 'Grace', 'Linus']

for (const teammate of teammates) {
  console.log(\`Hello, \${teammate}!\`)
}

console.log('JavaScript is running in a Web Worker.')`,
  },
  {
    id: 'file-hello-lua',
    parentId: 'folder-src',
    name: 'hello.lua',
    type: 'file',
    language: 'lua',
    content: `local teammates = { "Ada", "Grace", "Linus" }

for _, teammate in ipairs(teammates) do
  print("Hello, " .. teammate .. "!")
end

print("Lua is running through Wasmoon in a Web Worker.")`,
  },
  {
    id: 'file-hello-typescript',
    parentId: 'folder-src',
    name: 'hello.ts',
    type: 'file',
    language: 'typescript',
    content: `type Teammate = {
  name: string
  role: string
}

const teammate: Teammate = {
  name: 'Ada',
  role: 'compiler pioneer',
}

console.log(\`Hello, \${teammate.name}!\`)
console.log(\`Role: \${teammate.role}\`)
console.log('TypeScript was compiled before this code ran.')`,
  },
  {
    id: 'file-team-sql',
    parentId: 'folder-src',
    name: 'team.sql',
    type: 'file',
    language: 'sql',
    content: `DROP TABLE IF EXISTS teammates;

CREATE TABLE teammates (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  commits INTEGER NOT NULL
);

INSERT INTO teammates (name, role, commits) VALUES
  ('Ada', 'Compiler pioneer', 42),
  ('Grace', 'Systems pioneer', 37),
  ('Linus', 'Kernel maintainer', 29);

SELECT name, role, commits
FROM teammates
ORDER BY commits DESC;`,
  },
  {
    id: 'folder-tests',
    parentId: 'folder-root',
    name: 'tests',
    type: 'folder',
  },
  {
    id: 'file-test-calculations',
    parentId: 'folder-tests',
    name: 'test_calculations.py',
    type: 'file',
    language: 'python',
    content: `import unittest

from calculations import average_numbers, total_numbers


class TestCalculations(unittest.TestCase):
    def test_total(self):
        self.assertEqual(total_numbers([2, 3, 5]), 10)

    def test_average(self):
        self.assertEqual(average_numbers([2, 4, 6]), 4)


if __name__ == "__main__":
    unittest.main()`,
  },
]

export const STARTER_FILE_ID = 'file-main'
