// @zvndev/yable-react — React adapter for YableTables

declare module '@zvndev/yable-core' {
  interface TableStyleExtensions {
    react: import('react').CSSProperties
  }
}

// Re-export core types consumers will need
export type {
  RowData,
  ColumnDef,
  ColumnDefBase,
  AccessorKeyColumnDef,
  AccessorFnColumnDef,
  DisplayColumnDef,
  GroupColumnDef,
  TableOptions,
  TableOptionsResolved,
  Table as TableInstance,
  Row,
  Cell,
  Column,
  Header,
  HeaderGroup,
  CellContext,
  HeaderContext,
  TableState,
  SortingState,
  ColumnFiltersState,
  PaginationState,
  RowSelectionState,
  ExpandedState,
  ColumnOrderState,
  ColumnPinningState,
  RowPinningState,
  VisibilityState,
  ColumnSizingState,
  ColumnSizingInfoState,
  EditingState,
  Updater,
  OnChangeFn,
  SortDirection,
  SortingFn,
  FilterFn,
  FilterExpression,
  FilterGroup,
  FilterCondition,
  FilterOperator,
  AggregationFn,
  ColumnMeta,
  UndoRedoState,
  UndoAction,
  ClipboardOptions,
  ExportScope,
  ExportOptions,
  FillHandleState,
  FormulaState,
  RowDragState,
  PivotConfig,
  PivotState,
  KeyboardNavigationCell,
  KeyboardNavigationState,
  KeyboardNavigationDirection,
  KeyboardNavigationAction,
  RowDragEvent,
  RowDragEndEvent,
  RowReorderEvent,
  RowEditEvent,
  RowEditCommitEvent,
  CellFlashEvent,
} from '@zvndev/yable-core'

// Re-export core utilities
export {
  createColumnHelper,
  sortingFns,
  filterFns,
  createExpressionFilter,
  parseFilterExpression,
  serializeFilterExpression,
  aggregationFns,
  functionalUpdate,
} from '@zvndev/yable-core'

// Re-export i18n
export {
  en,
  createLocale,
  setDefaultLocale,
  getDefaultLocale,
  resetLocale,
} from '@zvndev/yable-core'

export type { YableLocale, PartialLocale } from '@zvndev/yable-core'

// React-specific types
export type {
  TableProps,
  TableRowProps,
  TableCellProps,
  TableHeaderCellProps,
  StatusBarPanelConfig,
  StatusBarPanelProps,
  AdaptiveTableLayoutMode,
  AdaptiveTableLayoutOptions,
  AdaptiveTableCardContext,
} from './types'

// Hooks
export { useTable } from './useTable'
export type { UseTableOptions } from './useTable'
export { useServerTable } from './hooks/useServerTable'
export { useServerGroups } from './hooks/useServerGroups'
export { useSavedViews } from './hooks/useSavedViews'
export type {
  SavedView,
  SavedViewState,
  UseSavedViewsOptions,
  UseSavedViewsReturn,
} from './hooks/useSavedViews'
export type {
  ServerGroupPath,
  ServerGroupQuery,
  ServerGroupFetchArgs,
  ServerGroupPage,
  ServerGroupItem,
  ServerGroupRow,
  ServerGroupBranch,
  UseServerGroupsOptions,
  ServerGroupsController,
} from './hooks/useServerGroups'
export type {
  ServerTableController,
  ServerTableFetchArgs,
  ServerTableFetchResult,
  ServerTableUpdateArgs,
  UseServerTableOptions,
} from './hooks/useServerTable'
export { useTablePersistence } from './hooks/useTablePersistence'
export type {
  UseTablePersistenceOptions,
  UseTablePersistenceReturn,
} from './hooks/useTablePersistence'
export { useVirtualization } from './hooks/useVirtualization'
export type {
  VirtualRow,
  UseVirtualizationOptions,
  UseVirtualizationResult,
} from './hooks/useVirtualization'
export { useColumnVirtualization } from './hooks/useColumnVirtualization'
export type {
  VirtualColumn,
  UseColumnVirtualizationOptions,
  UseColumnVirtualizationResult,
} from './hooks/useColumnVirtualization'
// Pretext-powered measurement hooks (`usePretextMeasurement`,
// `useTableRowHeights`, `DEFAULT_TEXT_RECIPE`) live behind the
// `@zvndev/yable-react/pretext` subpath so the optional `@chenglou/pretext`
// dynamic import stays out of this entry's bundle — see ./pretext.ts.
// The TYPES stay exported here (they are erased at build time and carry no
// runtime pretext reference) so type-only imports keep working.
export type {
  CellMeasurement,
  UsePretextMeasurementOptions,
  UsePretextMeasurementResult,
} from './hooks/usePretextMeasurement'
export { useAutoMeasurements, resolveMeasureRecipe } from './hooks/useAutoMeasurements'
export type { AutoMeasurementsOptions } from './hooks/useAutoMeasurements'
export type { UseTableRowHeightsOptions } from './hooks/useTableRowHeights'
export { getMeasureRecipeForCellType, getRegisteredCellTypes } from './cells/resolver'

// Context
export { useTableContext, useOptionalTableContext, TableProvider } from './context'

// Project-wide defaults provider
export { YableProvider, useYableDefaults } from './YableProvider'
export type { YableDefaults } from './YableProvider'
export {
  createYableConfig,
  resolveYableProfile,
  getYableDefaultColumnDef,
  applyYableConfigToColumns,
} from './config'
export type {
  YableConfig,
  YableTableProfile,
  ResolvedYableProfile,
  YableTableVisualConfig,
  YableColumnConfig,
  YableColumnConfigSet,
  YableRowConfig,
  YableCellConfig,
  YableCellConfigSet,
} from './config'

// Components
export { Table } from './components/Table'
export { TableHeader } from './components/TableHeader'
export { TableBody } from './components/TableBody'
export { TableCell } from './components/TableCell'
export { TableFooter } from './components/TableFooter'
export { Pagination } from './components/Pagination'
export { GlobalFilter } from './components/GlobalFilter'
export { TableToolbar } from './components/TableToolbar'
export type { TableToolbarProps, ToolbarCommand } from './components/TableToolbar'
export { FilterBuilder } from './components/FilterBuilder'
export type {
  FilterBuilderProps,
  FilterBuilderLabels,
  FilterBuilderColumn,
} from './components/FilterBuilder'
export { getTableCommands } from './commands'
export { FloatingFilter } from './components/FloatingFilter'
export { SetFilter } from './components/SetFilter'
export { SortIndicator } from './components/SortIndicator'
export { ErrorBoundary, CellErrorBoundary } from './components/ErrorBoundary'
export { RowEditControls } from './components/RowEditControls'
export type { RowEditControlsProps } from './components/RowEditControls'

// Form components (editing)
export { CellInput } from './form/CellInput'
export { CellSelect } from './form/CellSelect'
export { CellCheckbox } from './form/CellCheckbox'
export { CellToggle } from './form/CellToggle'
export { CellDatePicker } from './form/CellDatePicker'

// Display cell types (styled data — no custom components needed)
export {
  CellBadge,
  CellCurrency,
  CellStatus,
  CellNumeric,
  CellRating,
  CellBoolean,
  CellProgress,
  CellDate,
  CellLink,
} from './cells'
export type {
  CellBadgeProps,
  CellCurrencyProps,
  CellStatusProps,
  CellNumericProps,
  CellRatingProps,
  CellBooleanProps,
  CellProgressProps,
  CellDateProps,
  CellLinkProps,
  CellMeasureRecipe,
} from './cells'

// Feature hooks
export { useClipboard } from './hooks/useClipboard'
export type { UseClipboardOptions } from './hooks/useClipboard'
export { useKeyboardNavigation } from './hooks/useKeyboardNavigation'
export type { UseKeyboardNavigationOptions } from './hooks/useKeyboardNavigation'
export { useFillHandle } from './hooks/useFillHandle'
export type {
  FillHandleDragState,
  UseFillHandleOptions,
  UseFillHandleReturn,
} from './hooks/useFillHandle'

// Feature components
export { FillHandle } from './components/FillHandle'
export type { FillHandleProps } from './components/FillHandle'
export { UndoRedoControls } from './components/UndoRedoControls'
export type { UndoRedoControlsProps } from './components/UndoRedoControls'

// Row Dragging
export { DragHandle } from './components/DragHandle'
export { useRowDrag } from './hooks/useRowDrag'
export type { UseRowDragOptions, UseRowDragReturn } from './hooks/useRowDrag'

// Tree Data
export { TreeToggle } from './components/TreeToggle'

// Master/Detail
export { MasterDetail } from './components/MasterDetail'
export { ExpandIcon } from './components/ExpandIcon'

// Pivot
export { PivotConfigPanel } from './components/PivotConfig'
export type { PivotConfigProps, PivotFieldItem, PivotValueItem } from './components/PivotConfig'

// Loading Overlay
export { LoadingOverlay } from './components/LoadingOverlay'
export type { LoadingOverlayProps } from './components/LoadingOverlay'

// No Rows Overlay
export { NoRowsOverlay } from './components/NoRowsOverlay'
export type { NoRowsOverlayProps } from './components/NoRowsOverlay'

// Tooltip
export { Tooltip } from './components/Tooltip'
export type { TooltipProps } from './components/Tooltip'
export { useTooltip } from './hooks/useTooltip'
export type { UseTooltipOptions, TooltipPosition } from './hooks/useTooltip'

// Spreadsheet engines (re-exported from core for convenience)
export {
  FormulaEngine,
  formulaFunctions,
  FormulaError,
  PivotEngine,
  getPivotRowModel,
  generatePivotColumnDefs,
  getInitialPivotState,
  UndoStack,
  createUndoRedoIntegration,
} from '@zvndev/yable-core'
export type {
  FormulaFunction,
  PivotFieldConfig,
  PivotValueConfig,
  PivotColumn,
  PivotRow,
  UndoRedoOptions,
} from '@zvndev/yable-core'

// Async Commit (Task #10)
export { CellStatusBadge } from './components/CellStatusBadge'
export type { CellStatusBadgeProps } from './components/CellStatusBadge'
export { CommitError } from '@zvndev/yable-core'
export type {
  CellStatus as CellCommitStatus,
  CellPatch,
  CommitResult,
  CommitRecord,
  OnCommitFn,
  CommitsSlice,
  CommitErrorCells,
} from '@zvndev/yable-core'

// Status Bar
export { StatusBar } from './components/StatusBar'
export { StatusBarPanelComponent } from './components/StatusBarPanel'
export type { StatusBarPanelComponentProps } from './components/StatusBarPanel'

// Cell Flash
export { FlashCell } from './components/FlashCell'
export { useCellFlash } from './hooks/useCellFlash'
export type { UseCellFlashOptions } from './hooks/useCellFlash'

// Row Animation
export { useRowAnimation } from './hooks/useRowAnimation'
export type { UseRowAnimationOptions } from './hooks/useRowAnimation'

// Context Menu
export { ContextMenu } from './components/ContextMenu'
export { ContextMenuItem } from './components/ContextMenuItem'
export type { ContextMenuItemDef } from './components/ContextMenuItem'
export { useContextMenu } from './hooks/useContextMenu'

// Sidebar / Tool Panels
export { Sidebar } from './components/Sidebar'
export { ColumnsPanel } from './components/ColumnsPanel'
export { FiltersPanel } from './components/FiltersPanel'

// Print Layout
export { PrintLayout } from './components/PrintLayout'
export { usePrintLayout } from './hooks/usePrintLayout'
export type { UsePrintLayoutOptions } from './hooks/usePrintLayout'

// Theme
export { useTheme } from './hooks/useTheme'
export type { UseThemeOptions } from './hooks/useTheme'

// Column Presets
export { selectColumn } from './presets'
export type { SelectColumnOptions } from './presets'
export { rowNumberColumn } from './presets'
export type { RowNumberColumnOptions } from './presets'
export { actionsColumn } from './presets'
export type { ActionsColumnOptions, ActionItem } from './presets'
export { expandColumn } from './presets'
export type { ExpandColumnOptions } from './presets'

// Cell Layout Primitives
export { CellStack } from './primitives'
export type { CellStackProps } from './primitives'
export { CellRow } from './primitives'
export type { CellRowProps } from './primitives'
export { CellWithIcon } from './primitives'
export type { CellWithIconProps } from './primitives'
export { CellText } from './primitives'
export type { CellTextProps } from './primitives'

// Utilities
export { mergeEditChanges } from './utils/mergeEditChanges'
