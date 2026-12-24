const { passwordError } = require('../src/password');

describe('passwordError', () => {
  it('chấp nhận mật khẩu từ 8 ký tự, có chữ và số', () => {
    expect(passwordError('abc12345')).toBeNull();
    expect(passwordError('MatKhau123')).toBeNull();
  });

  it('từ chối mật khẩu ngắn hơn 8 ký tự', () => {
    expect(passwordError('abc1234')).toContain('8 ký tự');
  });

  it('từ chối mật khẩu thiếu chữ hoặc thiếu số', () => {
    expect(passwordError('12345678')).toContain('chữ và số');
    expect(passwordError('abcdefgh')).toContain('chữ và số');
  });

  it('từ chối giá trị không phải chuỗi', () => {
    expect(passwordError(undefined)).not.toBeNull();
    expect(passwordError(null)).not.toBeNull();
  });
});
