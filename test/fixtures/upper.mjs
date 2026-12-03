#!/usr/bin/env node
let text = ''
process.stdin.on('data', chunk => (text += chunk))
process.stdin.on('end', () => {
  const file = process.argv[2].replace('--stdin-filepath=', '')
  process.stdout.write(`${file}: ${text.toUpperCase()}`)
})
