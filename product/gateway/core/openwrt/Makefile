# OpenWrt package recipe. LAB_ONLY: never built or installed on a modem so far.
# iptables, ipset, tc, conntrack and dnsmasq are not listed on purpose. Their packages pull in
# kmods of OpenWrt's own kernel, which do not load into a vendor kernel, and dnsmasq-full
# collides with dnsmasq. "homenet-setup check" asks the running system for them instead.
include $(TOPDIR)/rules.mk

PKG_NAME:=homenet-core
PKG_VERSION:=0.1.0
PKG_RELEASE:=1

include $(INCLUDE_DIR)/package.mk

define Package/homenet-core
  SECTION:=net
  CATEGORY:=Network
  TITLE:=HomeNet gateway core (LAB_ONLY)
  DEPENDS:=+python3 +ip-full
  USERID:=hnxray:hnxray
  PKGARCH:=all
endef

define Package/homenet-core/description
  Policy, accounting, DNS and VPN core. Inert after installation until
  "homenet-setup enable" succeeds, which it refuses on every current device profile.
endef

define Package/homenet-core/conffiles
/etc/homenet/router.json
endef

define Build/Compile
endef

define Package/homenet-core/install
	sh $(CURDIR)/install-files.sh $(1)
endef

define Package/homenet-core/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || homenet-setup disable
endef

$(eval $(call BuildPackage,homenet-core))
