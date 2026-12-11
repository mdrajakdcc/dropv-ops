import { CKEditor } from '@ckeditor/ckeditor5-react';
import {
  Alignment,
  Autoformat,
  AutoImage,
  BlockQuote,
  Bold,
  ClassicEditor,
  Essentials,
  Heading,
  HorizontalLine,
  Image,
  ImageCaption,
  ImageInsert,
  ImageResize,
  ImageStyle,
  ImageToolbar,
  ImageUpload,
  Indent,
  IndentBlock,
  Italic,
  Link,
  LinkImage,
  List,
  Paragraph,
  PasteFromOffice,
  PictureEditing,
  RemoveFormat,
  SourceEditing,
  Strikethrough,
  Table,
  TableToolbar,
  Underline,
  Undo,
} from 'ckeditor5';
import 'ckeditor5/ckeditor5.css';
import { uploadProductImageFile } from './products/ProductImageField';

const plugins = [
  Alignment,
  Autoformat,
  AutoImage,
  BlockQuote,
  Bold,
  Essentials,
  Heading,
  HorizontalLine,
  Image,
  ImageCaption,
  ImageInsert,
  ImageResize,
  ImageStyle,
  ImageToolbar,
  ImageUpload,
  Indent,
  IndentBlock,
  Italic,
  Link,
  LinkImage,
  List,
  Paragraph,
  PasteFromOffice,
  PictureEditing,
  RemoveFormat,
  SourceEditing,
  Strikethrough,
  Table,
  TableToolbar,
  Underline,
  Undo,
  WebsiteS3UploadPlugin,
];

const toolbar = [
  'undo',
  'redo',
  '|',
  'heading',
  '|',
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'removeFormat',
  '|',
  'link',
  'insertImage',
  'bulletedList',
  'numberedList',
  'outdent',
  'indent',
  '|',
  'alignment',
  'blockQuote',
  'insertTable',
  'horizontalLine',
  '|',
  'sourceEditing',
];

function WebsiteS3UploadPlugin(editor: {
  plugins: {
    get: (name: string) => {
      createUploadAdapter: (loader: {
        file: Promise<File | null>;
        uploaded: number;
        uploadTotal: number;
      }) => {
        upload: () => Promise<{ default: string }>;
        abort: () => void;
      };
    };
  };
}) {
  editor.plugins.get('FileRepository').createUploadAdapter = (loader) => ({
    async upload() {
      const file = await loader.file;
      if (!file) throw new Error('No file selected');
      loader.uploadTotal = file.size;
      loader.uploaded = 0;
      const url = await uploadProductImageFile(file, (percent) => {
        loader.uploadTotal = file.size;
        loader.uploaded = Math.round((percent / 100) * file.size);
      });
      loader.uploaded = file.size;
      return { default: url };
    },
    abort() {},
  });
}

type Props = {
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
  editorId?: string;
};

export function LegalEditor({ value, onChange, disabled, editorId }: Props) {
  return (
    <div className="legal-editor">
      <CKEditor
        id={editorId}
        editor={ClassicEditor}
        data={value}
        disabled={disabled}
        config={{
          licenseKey: 'GPL',
          plugins,
          toolbar,
          image: {
            toolbar: [
              'imageTextAlternative',
              'toggleImageCaption',
              'imageStyle:inline',
              'imageStyle:block',
              'imageStyle:side',
              'resizeImage',
            ],
          },
          table: {
            contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'],
          },
        }}
        onChange={(_event, editor) => onChange(editor.getData())}
      />
    </div>
  );
}
