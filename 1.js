 // 存储所有交易对和进度信息
        let allSymbols = [];
        let processedCount = 0;
        let qualifiedSymbols = [];
        let chartInstances = [];
        let refreshInterval = null;
        const MONITOR_INTERVAL = 5 * 60 * 1000; // 5分钟监控间隔
        
        $(document).ready(function() {
            // 手动刷新按钮点击事件
            $('#manual-refresh').click(function() {
                startDataFetching();
            });
            
            // 停止监控按钮点击事件
            $('#stop-refresh').click(function() {
                stopDataFetching();
            });
            
            // 响应窗口调整大小事件，重新调整所有图表大小
            $(window).resize(function() {
                resizeAllCharts();
            });
        });
        
        // 调整所有图表大小
        function resizeAllCharts() {
            chartInstances.forEach(function(chart) {
                if (chart && typeof chart.resize === 'function') {
                    chart.resize();
                }
            });
        }
        
        // 开始获取数据
        function startDataFetching() {
            $('#error-message').hide();
            $('#loading').show().text('正在获取交易对列表...');
            $('#charts-container, #results-table').hide();
            processedCount = 0;
            qualifiedSymbols = [];
            chartInstances = [];
            
            // 清空之前的图表和表格
            $('#charts-container').empty();
            $('#results-table tbody').empty();
            
            // 获取用户选择的阈值和连续分钟数
            const threshold = parseFloat($('#threshold-select').val());
            const continuousMinutes = parseInt($('#continuous-select').val());
            
            // 币安API端点 - 获取所有交易对信息[8](@ref)
            $.ajax({
                url: 'https://fapi.binance.com/fapi/v1/exchangeInfo',
                method: 'GET',
                dataType: 'json',
                success: function(exchangeInfo) {
                    // 过滤出USDT永续合约
                    allSymbols = exchangeInfo.symbols.filter(symbol => 
                        symbol.quoteAsset === 'USDT' && 
                        symbol.status === 'TRADING' &&
                        symbol.symbol.endsWith('USDT')
                    ).map(symbol => symbol.symbol);
                    
                    if (allSymbols.length === 0) {
                        showError('未找到永续合约交易对');
                        return;
                    }
                    
                    $('#loading').text(`找到 ${allSymbols.length} 个交易对，开始检测连续涨幅...`);
                    $('#progress-fill').css('width', '0%');
                    $('#progress-text').text('0% (0/' + allSymbols.length + ')');
                    
                    // 开始检测连续涨幅达标的币种
                    detectQualifiedSymbols(threshold, continuousMinutes);
                },
                error: function(xhr, status, error) {
                    console.error('获取交易对信息失败:', error);
                    showError('获取交易对信息失败: ' + (xhr.responseJSON ? xhr.responseJSON.msg : error));
                }
            });
        }
        
        // 停止数据获取
        function stopDataFetching() {
            if (refreshInterval) {
                clearInterval(refreshInterval);
                refreshInterval = null;
                $('#progress-text').text('监控已停止');
            }
        }
        
        // 检测连续涨幅达标的币种
        function detectQualifiedSymbols(threshold, continuousMinutes) {
            const concurrentLimit = 3;
            let currentConcurrent = 0;
            let index = 0;
            
            function processNextBatch() {
                while (currentConcurrent < concurrentLimit && index < allSymbols.length) {
                    const symbol = allSymbols[index++];
                    currentConcurrent++;
                    
                    checkSymbolForContinuousGain(symbol, threshold, continuousMinutes).then(result => {
                        currentConcurrent--;
                        processedCount++;
                        
                        if (result && result.hasContinuousGain) {
                            qualifiedSymbols.push({
                                symbol: symbol,
                                currentPrice: result.currentPrice,
                                gainPercent: result.gainPercent,
                                continuousCount: result.continuousCount,
                                volume: result.volume
                            });
                        }
                        
                        // 更新进度
                        const progress = Math.round((processedCount / allSymbols.length) * 100);
                        $('#progress-fill').css('width', progress + '%');
                        $('#progress-text').text(`${progress}% (${processedCount}/${allSymbols.length}) - ${symbol}`);
                        
                        // 处理下一个
                        if (index < allSymbols.length) {
                            processNextBatch();
                        } else if (currentConcurrent === 0) {
                            // 所有请求完成
                            if (qualifiedSymbols.length > 0) {
                                // 按涨幅排序
                                qualifiedSymbols.sort((a, b) => b.gainPercent - a.gainPercent);
                                $('#loading').text(`找到 ${qualifiedSymbols.length} 个符合条件的币种，开始获取详细数据...`);
                                displayResultsTable();
                                fetchChartsData();
                            } else {
                                showError('未找到符合连续涨幅条件的交易对');
                            }
                        }
                    }).catch(() => {
                        currentConcurrent--;
                        processedCount++;
                        
                        // 更新进度
                        const progress = Math.round((processedCount / allSymbols.length) * 100);
                        $('#progress-fill').css('width', progress + '%');
                        $('#progress-text').text(`${progress}% (${processedCount}/${allSymbols.length}) - ${symbol}`);
                        
                        // 处理下一个
                        if (index < allSymbols.length) {
                            processNextBatch();
                        } else if (currentConcurrent === 0) {
                            if (qualifiedSymbols.length > 0) {
                                displayResultsTable();
                                fetchChartsData();
                            } else {
                                showError('未找到符合连续涨幅条件的交易对');
                            }
                        }
                    });
                }
            }
            
            processNextBatch();
        }
        
        // 检查单个交易对是否有连续涨幅
        function checkSymbolForContinuousGain(symbol, threshold, continuousMinutes) {
            return new Promise((resolve) => {
                // 获取30分钟的1分钟K线数据
                $.ajax({
                    url: 'https://fapi.binance.com/fapi/v1/klines',
                    method: 'GET',
                    data: {
                        symbol: symbol,
                        interval: '1m',
                        limit: 30 // 30根1分钟K线（30分钟数据）
                    },
                    dataType: 'json',
                    success: function(klineData) {
                        if (!klineData || klineData.length < continuousMinutes + 1) {
                            resolve(null);
                            return;
                        }
                        
                        try {
                            // 提取价格数据
                            const prices = klineData.map(k => parseFloat(k[4])); // 收盘价
                            const volume = parseFloat(klineData[klineData.length - 1][5]); // 最新成交量
                            
                            let maxContinuousGain = 0;
                            let currentContinuousGain = 0;
                            let continuousCount = 0;
                            
                            // 检查连续涨幅
                            for (let i = 1; i < prices.length; i++) {
                                if (prices[i - 1] > 0) {
                                    const gainPercent = ((prices[i] - prices[i - 1]) / prices[i - 1]) * 100;
                                    
                                    if (gainPercent >= threshold) {
                                        currentContinuousGain += gainPercent;
                                        continuousCount++;
                                        
                                        if (continuousCount >= continuousMinutes) {
                                            if (currentContinuousGain > maxContinuousGain) {
                                                maxContinuousGain = currentContinuousGain;
                                            }
                                        }
                                    } else {
                                        currentContinuousGain = 0;
                                        continuousCount = 0;
                                    }
                                }
                            }
                            
                            // 检查是否符合条件
                            if (maxContinuousGain > 0) {
                                resolve({
                                    hasContinuousGain: true,
                                    gainPercent: maxContinuousGain,
                                    currentPrice: prices[prices.length - 1],
                                    continuousCount: continuousMinutes,
                                    volume: volume
                                });
                            } else {
                                resolve(null);
                            }
                        } catch (e) {
                            console.error(`处理数据时出错 (${symbol}):`, e);
                            resolve(null);
                        }
                    },
                    error: function() {
                        console.error(`获取K线数据失败: ${symbol}`);
                        resolve(null);
                    }
                });
            });
        }
        
        // 显示结果表格
        function displayResultsTable() {
            $('#results-table tbody').empty();
            
            qualifiedSymbols.forEach((item, index) => {
                const row = `
                    <tr>
                        <td>${index + 1}</td>
                        <td>
                            <span class="symbol-link" onclick="openBinanceChart('${item.symbol}')">${item.symbol}</span>
                        </td>
                        <td>${item.currentPrice.toFixed(6)}</td>
                        <td class="positive">+${item.gainPercent.toFixed(2)}%</td>
                        <td>${item.continuousCount}分钟</td>
                        <td>${item.volume.toLocaleString()}</td>
                        <td><button class="refresh-btn" style="padding: 3px 8px; font-size: 12px;" onclick="viewChart('${item.symbol}')">查看图表</button></td>
                    </tr>
                `;
                
                $('#results-table tbody').append(row);
            });
            
            $('#results-table').show();
        }
        
        // 查看单个币种的图表
        function viewChart(symbol) {
            const symbolData = qualifiedSymbols.find(item => item.symbol === symbol);
            if (symbolData) {
                fetchSymbolChartData(symbol).then(data => {
                    if (data) {
                        displaySingleChart({
                            ...data,
                            gainPercent: symbolData.gainPercent,
                            continuousCount: symbolData.continuousCount
                        });
                    }
                });
            }
        }
        
        // 获取图表数据
        function fetchChartsData() {
            const concurrentLimit = 3;
            let currentConcurrent = 0;
            let index = 0;
            const chartData = [];
            
            function processNextBatch() {
                while (currentConcurrent < concurrentLimit && index < qualifiedSymbols.length) {
                    const symbolData = qualifiedSymbols[index++];
                    currentConcurrent++;
                    
                    fetchSymbolChartData(symbolData.symbol).then(data => {
                        currentConcurrent--;
                        
                        if (data) {
                            chartData.push({
                                ...data,
                                gainPercent: symbolData.gainPercent,
                                continuousCount: symbolData.continuousCount
                            });
                        }
                        
                        // 更新进度
                        const progress = Math.round((index / qualifiedSymbols.length) * 100);
                        $('#progress-fill').css('width', progress + '%');
                        $('#progress-text').text(`${progress}% (${index}/${qualifiedSymbols.length}) - ${symbolData.symbol}`);
                        
                        // 处理下一个
                        if (index < qualifiedSymbols.length) {
                            processNextBatch();
                        } else if (currentConcurrent === 0) {
                            // 所有请求完成
                            displayCharts(chartData);
                            
                            // 设置定时刷新
                            if (refreshInterval) {
                                clearInterval(refreshInterval);
                            }
                            
                            refreshInterval = setInterval(() => {
                                startDataFetching();
                            }, MONITOR_INTERVAL);
                        }
                    }).catch(() => {
                        currentConcurrent--;
                        
                        // 更新进度
                        const progress = Math.round((index / qualifiedSymbols.length) * 100);
                        $('#progress-fill').css('width', progress + '%');
                        $('#progress-text').text(`${progress}% (${index}/${qualifiedSymbols.length}) - ${symbolData.symbol}`);
                        
                        // 处理下一个
                        if (index < qualifiedSymbols.length) {
                            processNextBatch();
                        } else if (currentConcurrent === 0) {
                            displayCharts(chartData);
                            
                            // 设置定时刷新
                            if (refreshInterval) {
                                clearInterval(refreshInterval);
                            }
                            
                            refreshInterval = setInterval(() => {
                                startDataFetching();
                            }, MONITOR_INTERVAL);
                        }
                    });
                }
            }
            
            processNextBatch();
        }
        
        // 获取单个交易对的K线数据
        function fetchSymbolChartData(symbol) {
            return new Promise((resolve) => {
                // 获取30分钟的1分钟K线数据
                $.ajax({
                    url: 'https://fapi.binance.com/fapi/v1/klines',
                    method: 'GET',
                    data: {
                        symbol: symbol,
                        interval: '1m',
                        limit: 30 // 30根1分钟K线（30分钟数据）
                    },
                    dataType: 'json',
                    success: function(klineData) {
                        if (!klineData || klineData.length < 10) {
                            resolve(null);
                            return;
                        }
                        
                        try {
                            // 处理K线数据[7](@ref)
                            const times = klineData.map(k => {
                                const date = new Date(k[0]);
                                return date.toLocaleTimeString();
                            });
                            
                            const prices = klineData.map(k => parseFloat(k[4])); // 收盘价
                            const volumes = klineData.map(k => parseFloat(k[5])); // 成交量
                            const highs = klineData.map(k => parseFloat(k[2])); // 最高价
                            const lows = klineData.map(k => parseFloat(k[3])); // 最低价
                            
                            // 获取当前价格
                            const currentPrice = prices[prices.length - 1];
                            const highPrice = Math.max(...highs);
                            const lowPrice = Math.min(...lows);
                            
                            resolve({
                                symbol: symbol,
                                times: times,
                                prices: prices,
                                volumes: volumes,
                                currentPrice: currentPrice,
                                highPrice: highPrice,
                                lowPrice: lowPrice
                            });
                        } catch (e) {
                            console.error(`处理数据时出错 (${symbol}):`, e);
                            resolve(null);
                        }
                    },
                    error: function() {
                        console.error(`获取K线数据失败: ${symbol}`);
                        resolve(null);
                    }
                });
            });
        }
        
        // 显示单个图表
        function displaySingleChart(data) {
            // 清空图表容器
            $('#charts-container').empty();
            
            // 创建图表容器
            const chartBox = $('<div class="chart-box"></div>');
            const chartTitle = $(`<div class="chart-title">
                <span class="symbol-link" onclick="openBinanceChart('${data.symbol}')">${data.symbol}</span>
                - 当前价格: ${data.currentPrice.toFixed(6)} | 连续涨幅: <span class="positive">+${data.gainPercent.toFixed(2)}%</span> | 持续时间: ${data.continuousCount}分钟
            </div>`);
            const chartDiv = $('<div class="chart"></div>');
            
            chartBox.append(chartTitle);
            chartBox.append(chartDiv);
            $('#charts-container').append(chartBox);
            
            // 初始化ECharts图表[9](@ref)
            const chart = echarts.init(chartDiv[0]);
            chartInstances.push(chart); // 存储图表实例
            
            // 配置图表选项[10](@ref)
            const option = {
                backgroundColor: '#1e1e1e',
                animation: false,
                tooltip: {
                    trigger: 'axis',
                    axisPointer: {
                        type: 'cross',
                        label: {
                            backgroundColor: '#6a7985'
                        }
                    }
                },
                legend: {
                    data: ['价格', '成交量'],
                    textStyle: {
                        color: '#e0e0e0'
                    }
                },
                grid: {
                    left: '3%',
                    right: '4%',
                    bottom: '3%',
                    containLabel: true
                },
                xAxis: [
                    {
                        type: 'category',
                        boundaryGap: false,
                        data: data.times,
                        axisLabel: {
                            color: '#e0e0e0',
                            rotate: 45
                        },
                        axisLine: {
                            lineStyle: {
                                color: '#e0e0e0'
                            }
                        }
                    }
                ],
                yAxis: [
                    {
                        type: 'value',
                        name: '价格',
                        position: 'left',
                        axisLabel: {
                            formatter: '{value}',
                            color: '#e0e0e0'
                        },
                        axisLine: {
                            lineStyle: {
                                color: '#e0e0e0'
                            }
                        },
                        splitLine: {
                            lineStyle: {
                                color: '#2d2d2d'
                            }
                        }
                    },
                    {
                        type: 'value',
                        name: '成交量',
                        position: 'right',
                        axisLabel: {
                            formatter: '{value}',
                            color: '#e0e0e0'
                        },
                        axisLine: {
                            lineStyle: {
                                color: '#e0e0e0'
                            }
                        },
                        splitLine: {
                            show: false
                            }
                    }
                ],
                series: [
                    {
                        name: '价格',
                        type: 'line',
                        data: data.prices,
                        smooth: true,
                        symbol: 'none',
                        itemStyle: {
                            color: '#ffeb3b'
                        },
                        lineStyle: {
                            width: 2
                        },
                        markPoint: {
                            data: [
                                {
                                    type: 'max', 
                                    name: '最高价',
                                    itemStyle: {
                                        color: '#4caf50'
                                    }
                                },
                                {
                                    type: 'min', 
                                    name: '最低价',
                                    itemStyle: {
                                        color: '#ff5252'
                                    }
                                },
                                {
                                    coord: [data.times.length - 1, data.prices[data.prices.length - 1]],
                                    name: '当前价',
                                    itemStyle: {
                                        color: '#ffeb3b'
                                    },
                                    symbol: 'circle',
                                    symbolSize: 10
                                }
                            ]
                        }
                    },
                    {
                        name: '成交量',
                        type: 'bar',
                        yAxisIndex: 1,
                        data: data.volumes,
                        itemStyle: {
                            color: function(params) {
                                return params.dataIndex > 0 && data.prices[params.dataIndex] > data.prices[params.dataIndex - 1] 
                                    ? '#4caf50' 
                                    : '#ff5252';
                            }
                        }
                    }
                ],
                dataZoom: [
                    {
                        type: 'inside',
                        start: 0,
                        end: 100
                    },
                    {
                        type: 'slider',
                        show: true,
                        start: 0,
                        end: 100,
                        bottom: '0%'
                    }
                ]
            };
            
            // 设置图表选项并渲染
            chart.setOption(option);
            
            // 显示图表容器
            $('#charts-container').show();
        }
        
        // 显示所有图表
        function displayCharts(chartData) {
            $('#loading').hide();
            
            if (chartData.length === 0) {
                showError('未获取到有效的图表数据');
                return;
            }
            
            // 为每个交易对创建图表
            chartData.forEach((data, index) => {
                if (!data) return;
                
                // 创建图表容器
                const chartBox = $('<div class="chart-box"></div>');
                const chartTitle = $(`<div class="chart-title">
                    <span class="symbol-link" onclick="openBinanceChart('${data.symbol}')">${data.symbol}</span>
                    - 当前价格: ${data.currentPrice.toFixed(6)} | 连续涨幅: <span class="positive">+${data.gainPercent.toFixed(2)}%</span> | 持续时间: ${data.continuousCount}分钟
                </div>`);
                const chartDiv = $('<div class="chart"></div>');
                
                chartBox.append(chartTitle);
                chartBox.append(chartDiv);
                $('#charts-container').append(chartBox);
                
                // 初始化ECharts图表
                const chart = echarts.init(chartDiv[0]);
                chartInstances.push(chart); // 存储图表实例
                
                // 配置图表选项
                const option = {
                    backgroundColor: '#1e1e1e',
                    animation: false,
                    tooltip: {
                        trigger: 'axis',
                        axisPointer: {
                            type: 'cross',
                            label: {
                                backgroundColor: '#6a7985'
                            }
                        }
                    },
                    legend: {
                        data: ['价格', '成交量'],
                        textStyle: {
                            color: '#e0e0e0'
                        }
                    },
                    grid: {
                        left: '3%',
                        right: '4%',
                        bottom: '3%',
                        containLabel: true
                    },
                    xAxis: [
                        {
                            type: 'category',
                            boundaryGap: false,
                            data: data.times,
                            axisLabel: {
                                color: '#e0e0e0',
                                rotate: 45
                            },
                            axisLine: {
                                lineStyle: {
                                    color: '#e0e0e0'
                                }
                            }
                        }
                    ],
                    yAxis: [
                        {
                            type: 'value',
                            name: '价格',
                            position: 'left',
                            axisLabel: {
                                formatter: '{value}',
                                color: '#e0e0e0'
                            },
                            axisLine: {
                                lineStyle: {
                                    color: '#e极e0e0'
                                }
                            },
                            splitLine: {
                                lineStyle: {
                                    color: '#2d2d2d'
                                }
                            }
                        },
                        {
                            type: 'value',
                            name: '成交量',
                            position: 'right',
                            axisLabel: {
                                formatter: '{value}',
                                color: '#e0e0e0'
                            },
                            axisLine: {
                                lineStyle: {
                                    color: '#e0e0e极'
                                }
                            },
                            splitLine: {
                                show: false
                            }
                        }
                    ],
                    series: [
                        {
                            name: '价格',
                            type: 'line',
                            data: data.prices,
                            smooth: true,
                            symbol: 'none',
                            itemStyle: {
                                color: '#ffeb3b'
                            },
                            lineStyle: {
                                width: 2
                            },
                            markPoint: {
                                data: [
                                    {
                                        type: 'max', 
                                        name: '最高价',
                                        itemStyle: {
                                            color: '#4caf50'
                                        }
                                    },
                                    {
                                        type: 'min', 
                                        name: '最低价',
                                        itemStyle: {
                                            color: '#ff5252'
                                        }
                                    },
                                    {
                                        coord: [data.times.length - 1, data.prices[data.prices.length - 1]],
                                        name: '当前价',
                                        item极Style: {
                                            color: '#ffeb3b'
                                        },
                                        symbol: 'circle',
                                        symbolSize: 10
                                    }
                                ]
                            }
                        },
                        {
                            name: '成交量',
                            type: 'bar',
                            yAxisIndex: 1,
                            data: data.volumes,
                            itemStyle: {
                                color: function(params) {
                                    return params.dataIndex > 0 && data.prices[params.dataIndex] > data.prices[params.dataIndex - 1] 
                                        ? '#4caf50' 
                                        : '#ff5252';
                                }
                            }
                        }
                    ],
                    dataZoom: [
                        {
                            type: 'inside',
                            start: 0,
                            end: 100
                        },
                        {
                            type: 'slider',
                            show: true,
                            start: 0,
                            end: 100,
                            bottom: '0%'
                        }
                    ]
                };
                
                // 设置图表选项并渲染
                chart.setOption(option);
            });
            
            // 显示图表容器
            $('#charts-container').show();
            
            // 更新最后刷新时间
            const now = new Date();
            $('#update-time').text(now.toLocaleTimeString());
            
            // 更新进度文本
            $('#progress-text').text(`完成! 成功生成 ${chartData.length} 个交易对的图表`);
        }
        
        // 打开币安看盘界面
        function openBinanceChart(symbol) {
            window.open(`https://www.binance.com/zh-CN/trade/${symbol}_PERPETUAL?type=isolated`, '_blank');
        }
        
        // 显示错误信息
        function showError(message) {
            $('#loading').hide();
            $('#charts-container, #results-table').hide();
            $('#error-message').text(message).show();
        }