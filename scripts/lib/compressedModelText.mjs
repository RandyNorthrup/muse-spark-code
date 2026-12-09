// Lossless Node-only encoding of immutable model instructions. Keys remain
// literal so the existing block/readership split guards keep their full scope.
import { readCompiledSource } from './compiledSources.mjs'
import { foldConstantSource } from './foldedConstants.mjs'
import path from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import ts from 'typescript'

const SOURCE = 'src/shared/constants.ts'
const BLOCKS = new Set([
  'MODEL_TEXT',
  'MODEL_API_MODEL_TEXT',
  'CODE_INTEL_MODEL_TEXT',
  'TEAM_MODEL_TEXT',
  'TEAM_BUILTIN_ROLE_TEXT',
])

function propertyKeyText(name) {
  if (ts.isIdentifier(name)) return name.text
  if (ts.isStringLiteral(name)) return JSON.stringify(name.text)
  throw new Error('Model text property key must be an identifier or string literal')
}

function packObjectLiteral(objectLiteral, values) {
  const parts = objectLiteral.properties.map((property) => {
    if (!ts.isPropertyAssignment(property)) {
      throw new Error('Model text must contain property assignments only')
    }
    const key = propertyKeyText(property.name)
    if (
      ts.isStringLiteral(property.initializer) ||
      ts.isNoSubstitutionTemplateLiteral(property.initializer)
    ) {
      const index = values.length
      values.push(property.initializer.text)
      return `${key}:values[${String(index)}]`
    }
    if (ts.isObjectLiteralExpression(property.initializer)) {
      return `${key}:${packObjectLiteral(property.initializer, values)}`
    }
    throw new Error('Model text must contain literal strings or nested literal objects only')
  })
  return `{${parts.join(',')}}`
}

/** @param {boolean} isProduction @returns {import('esbuild').Plugin} */
export function compressedModelText(isProduction) {
  return {
    name: 'compressed-model-text',
    setup(build) {
      build.onLoad({ filter: /[/\\]shared[/\\]constants\.ts$/ }, (args) => {
        if (!isProduction || path.resolve(args.path) !== path.resolve(SOURCE)) return
        // Folded first (foldedConstants.mjs): this plugin answers for the file.
        const source = foldConstantSource(readCompiledSource(args.path), args.path)
        const tree = ts.createSourceFile(args.path, source, ts.ScriptTarget.Latest, true)
        const replacements = []
        for (const statement of tree.statements) {
          if (!ts.isVariableStatement(statement)) continue
          for (const declaration of statement.declarationList.declarations) {
            if (!BLOCKS.has(declaration.name.getText(tree))) continue
            const literal = declaration.initializer
            const objectLiteral =
              literal !== undefined && ts.isAsExpression(literal) ? literal.expression : literal
            if (
              literal === undefined ||
              objectLiteral === undefined ||
              !ts.isObjectLiteralExpression(objectLiteral)
            )
              throw new Error('Model text must be a literal object')
            const values = []
            const shape = packObjectLiteral(objectLiteral, values)
            const packed = brotliCompressSync(JSON.stringify(values)).toString('base64')
            // The IIFE is pure because its only input is our canonical literal table.
            // Unused blocks still disappear completely, including their decoder.
            const contents = `/* @__PURE__ */(()=>{const values=unpackModelText(${JSON.stringify(packed)});return ${shape}})()`
            replacements.push({ start: literal.getStart(tree), end: literal.end, contents })
          }
        }
        if (replacements.length !== BLOCKS.size) throw new Error('A model text block disappeared')
        let contents = source
        for (const replacement of replacements.toReversed())
          contents =
            contents.slice(0, replacement.start) +
            replacement.contents +
            contents.slice(replacement.end)
        contents = `const unpackModelText=(packed)=>JSON.parse(require('node:zlib').brotliDecompressSync(Buffer.from(packed,'base64')).toString('utf8'));\n${contents}`
        return {
          contents,
          loader: 'ts',
          resolveDir: path.dirname(args.path),
          watchFiles: [args.path],
        }
      })
    },
  }
}
