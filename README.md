# 时序 Chronos

Chronos 用来排每天的时间表，也记录每件事实际花了多久。比如把平日的学习安排存成模板，今天有事就把其中一项挪到晚上，开始做时点一下计时。到了晚上，可以在统计页对照原来的计划看看时间花在哪了。

[打开网页版](https://dvesiz.github.io/chronos/app/) · [下载 Android APK](https://github.com/Dvesiz/chronos/releases/latest) · [English](README.en.md)

## 怎么用

在「我的」里编辑每日模板，第二天的计划会按模板生成。当天新增、延后或跳过的任务，可以直接在今日计划里改。

计时可以从任务卡片开始，也可以在专注页单独开一轮番茄钟，选倒计时或正计时。想回顾最近的安排，可以在统计页看计划时长和实际投入，也可以写一句当天的复盘，再看一周的记录。

Android 版支持 8.0 及以上。打开下载页，在 **Assets** 里选 `.apk` 文件。需要系统提醒、桌面小组件或「极度沉浸」遮罩时，用 Android 版。

## 界面截图

**手机**

<p>
  <img src="docs/img/home-mobile.png" width="28%" alt="手机上的今日计划">
  <img src="docs/img/focus-mobile.png" width="28%" alt="手机上的专注计时">
  <img src="docs/img/stats-mobile.png" width="28%" alt="手机上的统计">
</p>

**横屏**

<p>
  <img src="docs/img/home.png" width="32%" alt="横屏今日计划">
  <img src="docs/img/focus.png" width="32%" alt="横屏专注计时">
  <img src="docs/img/stats.png" width="32%" alt="横屏统计">
</p>

## 同步和备份

不登录也能排计划和计时，记录会留在当前设备或浏览器。要在网页和 Android 之间接着用，在两端用同一个邮箱登录。没看到另一端的修改时，可以在「我的」点「立即同步」，再看同步状态。

换机、卸载或清除浏览器数据前，先在「我的」点「导出学习数据」，留一份 JSON。导入会覆盖当前记录。同步后发现记录不对时，也可以先导出当前数据，再看看「恢复同步前的本机数据」有没有可选快照。

## 从源码运行

在仓库根目录运行下面的命令，再打开 `http://127.0.0.1:8899/`。

```bash
python -m http.server 8899 --bind 127.0.0.1 --directory app/src/main/assets/www
```

[网页代码](app/src/main/assets/www/)由浏览器和 Android WebView 共用。[Android 代码](app/src/main/java/com/dvesiz/chronos/)负责系统提醒、小组件等功能。要自建邮箱登录和同步服务，看[后端说明](backend/README.md)。

用 Node.js 22 运行前后端测试。

```bash
cd backend
npm ci
npm run test:all
```

打包 APK 需要 Bash、Node.js、JDK 17 和 Android SDK Platform 35。在仓库根目录运行：

```bash
ANDROID_SDK=/path/to/android-sdk bash build.sh
```

脚本默认找 Build-Tools 35.0.0。装的是其他版本，可以用 `ANDROID_BUILD_TOOLS` 指定目录。APK 会放在 `build/`。要覆盖安装旧版，必须沿用它的签名密钥。

遇到问题可以[开一个 Issue](https://github.com/Dvesiz/chronos/issues)。同步问题请带上两端的版本、平台和操作顺序。

[MIT 许可证](LICENSE) · [版本记录](https://github.com/Dvesiz/chronos/releases)
