// @zvndev/yable-core — Formula Engine
// Manages formulas, dependency tracking, topological sort, and circular reference detection.

import type { RowData, Table } from '../../types'
import { parseFormula, FormulaError } from './parser'
import { evaluate } from './evaluator'
import {
  parseCellRef,
  parseRangeRef,
  clipRange,
  expandRange,
  cellRefToString,
  extractReferences,
} from './cellRef'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// The first unescaped underscore separates the IDs. Escaping only the row
// preserves existing keys for simple rows, even if column names contain "_".
export function formulaCellKey(rowId: string, columnId: string): string {
  return `${rowId.replace(/%/g, '%25').replace(/_/g, '%5F')}_${columnId}`
}

interface FormulaEntry {
  formula: string // Raw formula string (with leading '=')
  dependencies: string[] // Cell IDs this formula depends on
}

// ---------------------------------------------------------------------------
// FormulaEngine
// ---------------------------------------------------------------------------

export class FormulaEngine<TData extends RowData = any> {
  private table: Table<TData>
  private formulas: Map<string, FormulaEntry> = new Map()
  private computedValues: Map<string, unknown> = new Map()
  private errors: Map<string, string> = new Map()
  private referenced = new Set<string>()
  private inputs: unknown[] = []

  constructor(table: Table<TData>) {
    this.table = table
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  clear(): void {
    this.formulas.clear()
    this.computedValues.clear()
    this.errors.clear()
    this.referenced.clear()
    this.inputs = []
  }

  private currentInputs(): unknown[] {
    return [
      this.table.getCoreRowModel(),
      this.table.getVisibleLeafColumns(),
      this.table.getState().editing.pendingValues,
    ]
  }

  /**
   * Sets a formula on a cell. If the value starts with '=', it's treated as
   * a formula; otherwise, the formula is removed.
   */
  setFormula(rowId: string, columnId: string, formula: string): void {
    const cellId = formulaCellKey(rowId, columnId)

    if (!formula.startsWith('=')) {
      // Not a formula — remove any existing formula for this cell
      this.formulas.delete(cellId)
      this.computedValues.delete(cellId)
      this.errors.delete(cellId)
    } else {
      const entry: FormulaEntry = { formula, dependencies: [] }
      const inputs = this.currentInputs()
      const changed = this.formulas.size > 0 && inputs.some((v, i) => v !== this.inputs[i])
      this.inputs = inputs
      this.formulas.set(cellId, entry)
      // Independent registrations (e.g. one line total per row) need not
      // re-evaluate every preceding formula. A cycle necessarily references us.
      if (!changed && !this.referenced.has(cellId)) {
        this.errors.delete(cellId)
        this.computedValues.delete(cellId)
        this.prepare(cellId, entry)
        if (!this.referenced.has(cellId)) {
          if (!this.errors.has(cellId)) this.evaluateCell(cellId)
          return
        }
      }
    }
    this.evaluateAll()
  }

  getSnapshot() {
    return {
      formulas: Object.fromEntries(Array.from(this.formulas, ([id, entry]) => [id, entry.formula])),
      computedValues: Object.fromEntries(this.computedValues),
      errors: Object.fromEntries(this.errors),
    }
  }

  /**
   * Gets the raw formula string for a cell.
   */
  getFormula(rowId: string, columnId: string): string | undefined {
    const cellId = formulaCellKey(rowId, columnId)
    return this.formulas.get(cellId)?.formula
  }

  /**
   * Gets the computed value for a cell.
   */
  getComputedValue(rowId: string, columnId: string): unknown {
    const cellId = formulaCellKey(rowId, columnId)
    return this.computedValues.get(cellId)
  }

  /**
   * Gets the error message for a cell, if any.
   */
  getError(rowId: string, columnId: string): string | undefined {
    const cellId = formulaCellKey(rowId, columnId)
    return this.errors.get(cellId)
  }

  /**
   * Evaluates all formulas in dependency order.
   */
  evaluateAll(): void {
    this.inputs = this.formulas.size ? this.currentInputs() : []
    this.errors.clear()
    this.computedValues.clear()
    this.referenced.clear()
    // A1 coordinates may have moved after a data or visibility change.
    for (const [id, entry] of this.formulas) {
      this.prepare(id, entry)
    }
    const order = this.topologicalSort()

    for (const cellId of order) {
      if (!this.errors.has(cellId)) this.evaluateCell(cellId)
    }
  }

  /**
   * Checks if a cell has a formula.
   */
  hasFormula(rowId: string, columnId: string): boolean {
    return this.formulas.has(formulaCellKey(rowId, columnId))
  }

  // -----------------------------------------------------------------------
  // Dependency Extraction
  // -----------------------------------------------------------------------

  private prepare(id: string, entry: FormulaEntry): void {
    try {
      entry.dependencies = this.extractDependencies(entry.formula)
      for (const dep of entry.dependencies) this.referenced.add(dep)
    } catch (error) {
      entry.dependencies = []
      const message = error instanceof Error ? error.message : '#ERROR!'
      this.errors.set(id, message)
      this.computedValues.set(id, message)
    }
  }

  /**
   * Extracts cell IDs that a formula depends on.
   * Converts A1-style references to table cell IDs using the table's rows/columns.
   */
  private extractDependencies(formula: string): string[] {
    const deps: string[] = []
    const rows = this.table.getCoreRowModel().rows
    const columns = this.table.getVisibleLeafColumns()

    for (const ref of extractReferences(formula, rows.length, columns.length)) {
      if (ref.row < rows.length && ref.col < columns.length) {
        const row = rows[ref.row]!
        const col = columns[ref.col]!
        deps.push(formulaCellKey(row.id, col.id))
      }
    }

    return [...new Set(deps)]
  }

  // -----------------------------------------------------------------------
  // Topological Sort
  // -----------------------------------------------------------------------

  /**
   * Returns cell IDs in topological order (dependencies before dependents).
   * Uses Kahn's algorithm.
   */
  private topologicalSort(): string[] {
    const inDegree = new Map<string, number>()
    const graph = new Map<string, Set<string>>() // dep -> dependents

    // Initialize
    for (const [cellId, entry] of this.formulas) {
      if (!inDegree.has(cellId)) {
        inDegree.set(cellId, 0)
      }

      for (const dep of entry.dependencies) {
        if (!this.formulas.has(dep)) continue
        if (!graph.has(dep)) {
          graph.set(dep, new Set())
        }
        graph.get(dep)!.add(cellId)

        inDegree.set(cellId, (inDegree.get(cellId) ?? 0) + 1)
      }
    }

    // Find nodes with no incoming edges
    const queue: string[] = []
    for (const [cellId, degree] of inDegree) {
      if (degree === 0) {
        queue.push(cellId)
      }
    }

    for (let i = 0; i < queue.length; i++) {
      const cellId = queue[i]!
      const dependents = graph.get(cellId)
      if (dependents) {
        for (const dep of dependents) {
          const newDegree = (inDegree.get(dep) ?? 1) - 1
          inDegree.set(dep, newDegree)
          if (newDegree === 0) {
            queue.push(dep)
          }
        }
      }
    }

    // Remaining nodes participate in a cycle or depend on one.
    for (const [id, degree] of inDegree) {
      if (degree > 0) {
        this.errors.set(id, '#CIRCULAR!')
        this.computedValues.set(id, '#CIRCULAR!')
      }
    }

    return queue
  }

  // -----------------------------------------------------------------------
  // Cell Evaluation
  // -----------------------------------------------------------------------

  /**
   * Evaluates a single formula cell and stores the result.
   */
  private evaluateCell(cellId: string): void {
    const entry = this.formulas.get(cellId)
    if (!entry) return

    try {
      const ast = parseFormula(entry.formula)

      const getCellValue = (ref: string): unknown => {
        return this.resolveCellRef(ref)
      }

      const getRangeValues = (rangeRef: string): unknown[] => {
        return this.resolveRangeRef(rangeRef)
      }

      const result = evaluate(ast, getCellValue, getRangeValues)

      this.computedValues.set(cellId, result)
      this.errors.delete(cellId)
    } catch (error) {
      const message =
        error instanceof FormulaError
          ? error.message
          : error instanceof Error
            ? `#ERROR! ${error.message}`
            : '#ERROR!'

      this.errors.set(cellId, message)
      this.computedValues.set(cellId, message)
    }
  }

  // -----------------------------------------------------------------------
  // Cell/Range Resolution
  // -----------------------------------------------------------------------

  /**
   * Resolves an A1-style cell reference to the cell's value.
   */
  private resolveCellRef(ref: string): unknown {
    const parsed = parseCellRef(ref)
    if (!parsed) return undefined

    const rows = this.table.getCoreRowModel().rows
    const columns = this.table.getVisibleLeafColumns()

    if (parsed.row >= rows.length || parsed.col >= columns.length) {
      return undefined
    }

    const row = rows[parsed.row]!
    const col = columns[parsed.col]!
    const cellId = formulaCellKey(row.id, col.id)

    // Check if there's a computed formula value for this cell
    if (this.computedValues.has(cellId)) {
      return this.computedValues.get(cellId)
    }

    // Check pending values
    const pendingValue = this.table.getState().editing.pendingValues[row.id]?.[col.id]
    if (pendingValue !== undefined) {
      return pendingValue
    }

    // Fall back to the raw row value
    return row.getValue(col.id)
  }

  /**
   * Resolves a range reference (e.g., 'A1:A10') to an array of values.
   */
  private resolveRangeRef(rangeRef: string): unknown[] {
    const parsed = parseRangeRef(rangeRef)
    if (!parsed) return []

    const cells = expandRange(
      clipRange(
        parsed,
        this.table.getCoreRowModel().rows.length,
        this.table.getVisibleLeafColumns().length,
      ),
    )
    return cells.map((cell) => {
      const ref = cellRefToString(cell)
      return this.resolveCellRef(ref)
    })
  }
}
