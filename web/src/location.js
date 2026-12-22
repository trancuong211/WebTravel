export function requestLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Trình duyệt không hỗ trợ định vị.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
      },
      (error) => {
        if (error.code === 1) {
          reject(new Error('Bạn chưa cho phép truy cập vị trí. Hãy cho phép hoặc tự nhập tọa độ.'));
        } else {
          reject(new Error('Không lấy được vị trí hiện tại. Vui lòng thử lại.'));
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });
}
