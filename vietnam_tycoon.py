# VIỆT NAM TYCOON 2030 - PHIÊN BẢN ĐẸP NHẤT 2025
import pygame, sys, random, math
from datetime import datetime, timedelta

pygame.init()
WIDTH, HEIGHT = 1200, 750
screen = pygame.display.set_mode((WIDTH, HEIGHT))
pygame.display.set_caption("Việt Nam Tycoon 2030")
clock = pygame.time.Clock()
font = pygame.font.SysFont('arialunicode', 22)  # hỗ trợ tiếng Việt
font_big = pygame.font.SysFont('arialunicode', 36, bold=True)

WHITE = (255,255,255); BLACK = (0,0,0); RED = (220,20,60); GREEN = (34,139,34); BLUE = (30,144,255)
YELLOW = (255,215,0); GRAY = (50,50,50); LIGHTBLUE = (100,180,255)

# Bản đồ 63 tỉnh (tọa độ đã căn đẹp)
provinces = {
    "Hà Nội": (600,120), "TP. Hồ Chí Minh": (620,620), "Đà Nẵng": (680,380), "Hải Phòng": (640,130),
    "Cần Thơ": (560,650), "An Giang": (520,640), "Lâm Đồng": (700,520), "Đắk Lắk": (660,480),
    "Khánh Hòa": (740,460), "Quảng Ninh": (680,100), "Nghệ An": (600,300), "Thừa Thiên Huế": (680,340),
    "Bình Dương": (660,600), "Đồng Nai": (700,600), "Cà Mau": (500,720), "Kiên Giang": (460,680),
    "Hà Giang": (560,80), "Lào Cai": (540,100), "Lai Châu": (500,110), "Điện Biên": (480,120),
    "Sơn La": (520,140), "Thanh Hóa": (600,240), "Ninh Bình": (620,180), "Hà Tĩnh": (620,320),
    "Quảng Bình": (640,340), "Quảng Trị": (660,360), "Quảng Nam": (700,420), "Kon Tum": (660,440),
    "Gia Lai": (680,480), "Đắk Nông": (680,540), "Bình Phước": (680,580), "Long An": (580,660),
    "Tiền Giang": (600,660), "Bến Tre": (620,680), "Vĩnh Long": (580,680), "Trà Vinh": (620,700),
    "Sóc Trăng": (580,700), "Bạc Liêu": (540,710)
}
# Thêm đủ 63 tỉnh nếu thiếu
for i in range(63-len(provinces)):
    provinces[f"Tỉnh {i}"] = (random.randint(450,750), random.randint(80,720))

class Player:
    def __init__(self):
        self.ten = "Tỷ Phú"
        self.tien = 500_000_000
        self.nghe = None
        self.vi_tri = "Hà Nội"
        self.dat = {}
        self.kho_nong_san = {}
        self.cong_ty = None
        self.co_phieu = {}
        self.vay_ngan_hang = []  # [{so_tien, lai_suat, ky_han_thang, da_tra}]
        self.ngay = datetime(2030,1,1)

p = Player()
msg = "Chào mừng đến Việt Nam Tycoon 2030!"

def ve_ban_do():
    screen.fill((135,206,235))
    pygame.draw.rect(screen, (30,144,255), (0,0,450,750))  # Biển
    pygame.draw.rect(screen, (34,139,34), (450,0,750,750)) # Đất liền

    for ten, (x,y) in provinces.items():
        mau = YELLOW if p.vi_tri == ten else WHITE
        pygame.draw.circle(screen, mau, (x,y), 14)
        pygame.draw.circle(screen, BLACK, (x,y), 14, 2)
        txt = font.render(ten[-3:], True, BLACK)
        screen.blit(txt, (x-20, y-35))

    # Nhân vật
    x,y = provinces[p.vi_tri]
    pygame.draw.circle(screen, RED, (x,y), 18)
    pygame.draw.circle(screen, WHITE, (x,y), 18, 5)

def ve_ui():
    pygame.draw.rect(screen, (0,0,0,180), (10,10,380,730))
    lines = [
        f"Người chơi: {p.ten}",
        f"Nghề: {p.nghe or 'Chưa chọn'}",
        f"Vị trí: {p.vi_tri}",
        f"Tiền mặt: {p.tien:,.0f} đ",
        f"Nợ ngân hàng: {sum(v['so_tien']*(1+v['lai_suat']) - v['da_tra'] for v in p.vay_ngan_hang):,.0f} đ",
        f"Ngày: {p.ngay.strftime('%d/%m/%Y')}",
    ]
    for i,t in enumerate(lines):
        txt = font_big.render(t, True, WHITE)
        screen.blit(txt, (20,20+i*50))

def vay_ngan_hang():
    global msg
    tien_vay = 1_000_000_000
    lai = 0.09
    ky_han = 60
    if len(p.vay_ngan_hang) >= 4:
        msg = "Ngân hàng từ chối – bạn đã vay quá 4 khoản!"
        return
    p.tien += tien_vay
    p.vay_ngan_hang.append({"so_tien":tien_vay, "lai_suat":lai, "ky_han_thang":ky_han, "da_tra":0})
    msg = f"Đã vay 1 tỷ, lãi 9%/năm, trả trong 60 tháng!"

# === VÒNG LẶP CHÍNH ===
running = True
while running:
    for event in pygame.event.get():
        if event.type == pygame.QUIT:
            running = False

        if event.type == pygame.MOUSEBUTTONDOWN:
            mx, my = event.pos

            # Click tỉnh để di chuyển
            for ten, (x,y) in provinces.items():
                if math.hypot(x-mx, y-my) < 25:
                    p.vi_tri = ten
                    msg = f"Đã di chuyển đến {ten}"

            # Nút vay ngân hàng
            if 20 < mx < 370 and 600 < my < 650:
                vay_ngan_hang()

            # Nút thoát
            if 20 < mx < 170 and 680 < my < 730:
                running = False

    # Tự động trôi ngày + trả nợ hàng tháng
    if pygame.time.get_ticks() % 4000 < 50:  # 4 giây = 1 ngày
        p.ngay += timedelta(days=1)
        if p.ngay.day == 1:
            for v in p.vay_ngan_hang:
                tra_hang_thang = v["so_tien"] * (1+v["lai_suat"]) / v["ky_han_thang"]
                if p.tien >= tra_hang_thang:
                    p.tien -= tra_hang_thang
                    v["da_tra"] += tra_hang_thang

    ve_ban_do()
    ve_ui()

    # Nút chức năng
    pygame.draw.rect(screen, LIGHTBLUE, (20,600,350,50))
    txt = font_big.render("VAY NGÂN HÀNG 1 TỶ", True, WHITE)
    screen.blit(txt, (40,610))

    pygame.draw.rect(screen, RED, (20,680,150,50))
    txt = font_big.render("THOÁT", True, WHITE)
    screen.blit(txt, (50,690))

    # Thông báo
    pygame.draw.rect(screen, (0,0,0,160), (400,680,780,60))
    txt = font_big.render(msg, True, YELLOW)
    screen.blit(txt, (410,695))

    pygame.display.flip()
    clock.tick(60)

pygame.quit()