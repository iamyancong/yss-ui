/**
 * YSS UI 国际化语言包强类型定义
 */

export type YssLocaleName = 'zh-CN' | 'en-US' | 'zh-TW';

export interface YssCommonLocale {
  confirm: string;
  cancel: string;
  operation: string;
  more: string;
  collapse: string;
  expand: string;
  empty: string;
  search: string;
  reset: string;
  loading: string;
}

export interface YssTableLocale {
  actionTitle: string;
  more: string;
  confirmTitle: string;
  total: string;
}

export interface YssFormilyLocale {
  yes: string;
  no: string;
  arraySeparator: string;

  collapse: string;
  expand: string;
}

export interface YssFileImportLocale {
  title: string;
  downloadTemplate: string;
  cancel: string;
  nextStep: string;
  lastStep: string;
  confirmImport: string;
  exportErrorData: string;
  emptyFileMessage: string;
  singleFileMessage: string;
  uploadTip: string;
  invalidFileTypeMessage: string;
  invalidFileType: string;
  draggerText: string;
  draggerClick: string;
  resultSummary: string;
}

export interface YssCronLocale {
  dimensions: {
    second: string;
    minute: string;
    hour: string;
    day: string;
    month: string;
    year: string;
  };
  modes: {
    every: string;
    interval: string;
    specific: string;
    range: string;
  };
  weeks: string[];
  controls: {
    everyPrefix: string;
    everyDay: string;
    everyInterval: string;
    from: string;
    start: string;
    specificPrefix: string;
    rangePrefix: string;
    to: string;
    week: string;
    day: string;
    daySuffix: string;
    dayStartSuffix: string;
    specificWeek: string;
    specificDay: string;
    lastDayOfMonth: string;
    lastWeekdayOfMonth: string;
    lastWeekOfMonthPrefix: string;
    beforeEndOfMonth: string;
    nearestWeekdayDistance: string;
    nearestWeekdaySuffix: string;
    nthWeekdayPrefix: string;
    nthWeekdayUnit: string;
    expression: string;
    reset: string;
    selectPlaceholder: string;
  };
}

export interface YssConditionBuilderLocale {
  removeGroup: string;

  and: string;
  or: string;
  operators: Record<string, string>;
  fieldPlaceholder: string;
  operatorPlaceholder: string;
  startPlaceholder: string;
  endPlaceholder: string;
  betweenSeparator: string;
  selectPlaceholder: string;
  inputPlaceholder: string;
  addSibling: string;
  remove: string;
  addChild: string;
  childGroup: string;
  addCondition?: string;
}

export interface YssTreeLocale {
  searchPlaceholder: string;
  loadingTip: string;
}

export interface YssMonthCalendarLocale {
  today: string;
  loadingTip: string;
  previousMonth: string;
  nextMonth: string;
  backToToday: string;
  weekdays: string[];
}

export interface YssMonacoLocale {
  comment: string;
  upper: string;
  lower: string;
  singleQuote: string;
  doubleQuote: string;
  backticks: string;
  parentheses: string;
  copyLine: string;
  find: string;
  replace: string;
  commands: string;
  format: string;

  copy: string;
  copied: string;
  enterFullscreen: string;
  exitFullscreen: string;
  download: string;
  diffCopy: string;
  diffDownload: string;
  exitFullscreenHint: string;
}

export interface YssSplitPaneLocale {
  hideTop: string;
  hideBottom: string;
  resetHeight: string;
  expandTop: string;
  collapseTop: string;
  expandLeft: string;
  collapseLeft: string;
}

export interface YssSheetLocale {
  newWorkbook: string;
  loading: string;
  loadFailed: string;
}

export interface YssFilePreviewLocale {
  title: string;
  /** 文件切换下拉触发器的无障碍名称，参数 name / current / total */
  switcherLabel: string;
  /** 文件列表的无障碍名称，参数 total */
  switcherList: string;
  switcherSearch: string;
  switcherNoMatch: string;
  switcherUnsupported: string;
  switcherLegacy: string;
  untitled: string;
  loading: string;
  download: string;
  downloadAnyway: string;
  retry: string;
  fullscreen: string;
  exitFullscreen: string;
  /** 标题栏关闭按钮 */
  close: string;
  prev: string;
  next: string;
  /** 翻页按钮提示，{name} 为目标文件名 */
  prevTo: string;
  nextTo: string;
  counter: string;
  oversizeTitle: string;
  oversizeDesc: string;
  largeFileTitle: string;
  largeFileCellsDesc: string;
  /** 加载超时 */
  loadTimeout: string;
  /** 下载进度（已知总大小） */
  loadingProgress: string;
  /** 下载进度（未知总大小） */
  loadingProgressUnknown: string;
  /** 文本累计显示达到上限 */
  textLimit: string;
  /** CSV 显示行数达到上限 */
  csvLimit: string;
  csvLimitNotice: string;
  /** docx 页数较多的提示 */
  largeFilePagesDesc: string;
  /** 图片像素数超过上限 */
  oversizeImageDesc: string;
  /** 解析进度（如 Excel 在 Worker 里解析），{percent} 为 0~100 */
  parsingProgress: string;
  /** 表格单元格较多的提示条，{cells} 为单元格数 */
  excelLargeNotice: string;
  /** 表格文件较大的提示条（读不到单元格数时），{size} 为文件大小 */
  excelLargeSizeNotice: string;
  /** 冻结列过宽导致横向滚动条被挤没时，自动缩小后的提示条 */
  excelFreezeAutoZoomNotice: string;
  /** 表格单元格超过上限、只显示前面的行，{limit} 上限，{sheet} 工作表名，{rows} 显示的行数 */
  excelTruncatedNotice: string;
  /** 还有其他工作表也被截断，{count} 为数量 */
  excelTruncatedMore: string;
  /** Word 页数较多的提示条，{pages} 为页数 */
  docxLargePagesNotice: string;
  /** Word 文件较大的提示条，{size} 为文件大小 */
  docxLargeSizeNotice: string;
  /** pptx 页数较多时的提示条：{slides} 页数 */
  pptxLargeSlidesNotice: string;
  /** pptx 文件较大时的提示条：{size} 文件大小 */
  pptxLargeSizeNotice: string;
  largeFileSizeDesc: string;
  continuePreview: string;
  oversizeCellsDesc: string;
  oversizeDimensionDesc: string;
  emptyTitle: string;
  emptyDesc: string;
  mismatchTitle: string;
  mismatchDesc: string;
  /** 加密文档：标题（如「文档已加密」） */
  passwordRequiredTitle: string;
  /** 加密文档：说明（如「请输入密码打开文档」） */
  passwordRequiredDesc: string;
  /** 密码输入框占位 */
  passwordPlaceholder: string;
  /** 确认打开 */
  passwordConfirm: string;
  /** 取消（清空输入） */
  passwordCancel: string;
  /** 密码错误提示 */
  passwordWrong: string;
  /** 正在解密 */
  passwordDecrypting: string;
  /** 加密算法不受支持 */
  passwordUnsupported: string;
  /** 加密文件已损坏或被篡改（完整性校验未通过） */
  passwordCorrupted: string;
  missingDepTitle: string;
  missingDepDesc: string;
  unsupportedTitle: string;
  unsupportedDesc: string;
  errorTitle: string;
  /** 通用解析失败兜底说明 */
  errorDesc: string;
  httpError: string;
  networkError: string;
  textPartial: string;
  loadMore: string;
  /** CSV：切换到表格视图 */
  csvViewTable: string;
  /** CSV：切换到源文本视图 */
  csvViewSource: string;
  /** CSV：已全部显示，参数 rows、cols */
  csvSummary: string;
  /** CSV：还有未显示的行，参数 rows、cols */
  csvPartial: string;
  /** CSV：没有数据行 */
  csvNoData: string;
  /** 不支持预览时：旧版办公格式（doc / ppt 等）的转换建议 */
  legacyDesc: string;
  /** 未启用 pptx 预览时的提示（pptx 为实验性可选能力） */
  pptxOptInDesc: string;
  /** PPTX：演示文稿里没有幻灯片 */
  pptxNoSlides: string;
  /** PPTX：文件损坏或不是有效的 PPTX */
  pptxInvalid: string;
  /** PPTX：隐藏页（放映时跳过）的标记 */
  pptxHidden: string;
  /** PPTX：单页渲染失败 */
  pptxSlideError: string;
  /** PPTX：页码，参数 current、total */
  pptxPage: string;
  /** PPTX：图片格式浏览器无法显示（如 EMF / WMF / 损坏的 TIFF），参数 type 为格式名 */
  pptxImageUnsupported: string;
  /** PPTX：图片引用的文件在压缩包里不存在 */
  pptxImageMissing: string;
  /** PPTX：图片来自外部链接，为安全起见不自动加载 */
  pptxImageExternal: string;
  /** PPTX：图片尺寸过大，未显示 */
  pptxImageTooLarge: string;
  /** PPTX：图片数据损坏，浏览器无法显示 */
  pptxImageBroken: string;
  /** PPTX：文件内容超出安全上限（条目过多或解压后过大） */
  pptxTooLarge: string;
  /** Word：图片格式浏览器无法显示（TIFF / EMF / WMF），参数 type 为格式名 */
  docxImageUnsupported: string;
  /** 表格中有公式没有保存计算结果，{count} 为单元格数 */
  excelFormulaMissing: string;
  /** 表格打开时会被 Excel 重新计算（文件要求重算，或不是 Excel 保存的），预览显示的是保存的结果 */
  excelRecalcOnLoad: string;
  /** 表格：图表类型暂不支持预览（如瀑布图、旭日图、曲面图），显示在图表占位卡片上 */
  excelChartUnsupported: string;
  /** 表格：没有安装 echarts，图表显示为占位卡片 */
  excelChartNeedsEcharts: string;
  /** 表格：图表数据无法读取 */
  excelChartError: string;
  /** 表格：嵌入的对象（OLE，如嵌入的工作簿、文档），参数 type 为对象类型 */
  excelEmbeddedObject: string;
  /** 表格：工作表里的图表、图片太多，只显示前 {count} 个 */
  excelObjectsLimited: string;
  /** 表格：单元格超链接的提示，参数 target 为链接地址或位置 */
  excelLinkTip: string;
  /** 图片：预览区域的无障碍名称 */
  imageViewer: string;
  /** 图片：工具栏的无障碍名称 */
  imageToolbar: string;
  /** 图片：放大 */
  imageZoomIn: string;
  /** 图片：缩小 */
  imageZoomOut: string;
  /** 图片：按原始尺寸显示 */
  imageActualSize: string;
  /** 图片：适应窗口 */
  imageFit: string;
  /** 图片：向左旋转 */
  imageRotateLeft: string;
  /** 图片：向右旋转 */
  imageRotateRight: string;
  /** 图片：重置缩放与旋转 */
  imageReset: string;
  /** 图片：浏览器无法解码 */
  imageLoadFailed: string;
  imageLoading: string;
  imageSvgLargeNotice: string;
  /** 缩放：放大 */
  zoomIn: string;
  /** 缩放：缩小 */
  zoomOut: string;
  /** 缩放：比例下拉的无障碍名称，参数 zoom 为当前比例（如 100%） */
  zoomMenu: string;
  /** 缩放：适应宽度 */
  zoomFitWidth: string;
  /** 缩放：恢复 100% */
  zoomReset: string;
}

export interface YssLocale {
  name: YssLocaleName;
  common: YssCommonLocale;
  table: YssTableLocale;
  formily: YssFormilyLocale;
  fileImport: YssFileImportLocale;
  cron: YssCronLocale;
  conditionBuilder: YssConditionBuilderLocale;
  tree: YssTreeLocale;
  monthCalendar: YssMonthCalendarLocale;
  monaco: YssMonacoLocale;
  splitPane: YssSplitPaneLocale;
  sheet: YssSheetLocale;
  filePreview: YssFilePreviewLocale;
}
