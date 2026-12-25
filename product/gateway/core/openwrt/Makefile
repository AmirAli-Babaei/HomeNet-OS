# OpenWrt package recipe. LAB_ONLY: never built or installed on a modem so far.
# No kmod dependency on purpose: OpenWrt's modules do not load into a vendor kernel, so
# "homenet-setup check" reads the running kernel instead.
include $(TOPDIR)/rules.mk

PKG_NAME:=homenet-core
PKG_VERSION:=0.1.0
PKG_RELEASE:=1

include $(INCLUDE_DIR)/package.mk

define Package/homenet-core
  SECTION:=net
  CATEGORY:=Network
  TITLE:=HomeNet gateway core (LAB_ONLY)
  DEPENDS:=+python3 +iptables-zz-legacy +ip6tables-zz-legacy +ipset +tc-full +ip-full +conntrack +dnsmasq-full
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
