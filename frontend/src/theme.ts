import { createTheme, type MantineColorsTuple } from '@mantine/core';

// Xanh chủ đạo theo bản demo của BA (#0869ce)
const blue: MantineColorsTuple = ['#e7f1fd', '#cfe2fa', '#9fc4f4', '#6ba4ee', '#3f88e8', '#2277e4', '#0869ce', '#065bb4', '#04509f', '#02428a'];

export const theme = createTheme({
  primaryColor: 'blue',
  primaryShade: 6,
  colors: { blue },
  fontFamily: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  headings: { fontFamily: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', fontWeight: '700', sizes: { h2: { fontSize: '22px' } } },
  defaultRadius: 'sm',
  cursorType: 'pointer',
  components: {
    Button: { defaultProps: { size: 'sm' } },
    TextInput: { defaultProps: { size: 'sm' } },
    Select: { defaultProps: { size: 'sm', comboboxProps: { withinPortal: true } } },
    NumberInput: { defaultProps: { size: 'sm', thousandSeparator: '.', decimalSeparator: ',', hideControls: true } },
  },
});
