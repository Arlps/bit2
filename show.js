           
			
			// displayNewListings();
			
			const intervals = [
			    { text: '1m', value: '1m' },
			    { text: '5m', value: '5m' },
			    { text: '15m', value: '15m' },
			    { text: '30m', value: '30m' },
			    { text: '1h', value: '1h'},
			    { text: '4h', value: '4h' },
			    { text: '1d', value: '1d' },
			    { text: '1w', value: '1w' }
			];
			
			var $dom=$('<select id="chooseTime"></select>');
			for (var i = 0; i < intervals.length; i++) {
				$dom.append($("<option value="+intervals[i].value+">"+intervals[i].value+"</option>"))
			}
			
			$(".chart-container").before($dom);
			$("#chooseTime").change(function(){
				var thistime=$(this).val();
				$(".interval-btn").each(function(idx,item){
					if($(item).data("interval")==thistime){
						$(item).trigger("click")
					}
				})
			})
			const charts = {};
			let newListings = [];
			var kedu="1d";
			
			
			//显示新上线币种的图表
   //          function displayNewListings(newListings) {
   //              $('#loadingIndicator').hide();
                
   //              newListings.forEach(symbolInfo => {
   //                  const symbol = symbolInfo.symbol;
   //                  addChart(symbol);
   //              });
                
   //              // 启动定时刷新
   //              startAutoRefresh();
   //          }
   
			//对象数组中的名称属性
			function startShow(arr,time){
				console.log("start===========")
				kedu=time;
				for (var i = 0; i < arr.length; i++) {
					if(arr[i].value==kedu){
						arr[i].default=true;
					}
				}
				$(".chart-box").remove();
				newListings=arr.map(a=>a.symbol);
				if (newListings.length > 0) {
				    displayNewListings();
				} else {
				    $('#loadingIndicator').html('<div class="text-center">没有数据</div>');
				}
			}
			
			//直接名称数组
			function startShow2(arr,time){
				kedu=time;
				for (var i = 0; i < arr.length; i++) {
					if(arr[i].value==kedu){
						arr[i].default=true;
					}
				}
				$(".chart-box").remove();
				newListings=arr
				if (newListings.length > 0) {
				    displayNewListings();
				} else {
				    $('#loadingIndicator').html('<div class="text-center">没有数据</div>');
				}
			}
			
			
			// 显示新上线币种的图表
			function displayNewListings() {
			    $('#loadingIndicator').hide();
			    
				for(var i=0;i<newListings.length;i++){
					 const symbol = newListings[i];
					 addChart(symbol);
				}
			    
			    // 启动定时刷新
			    startAutoRefresh();
			}
			
			// 启动定时刷新
			function startAutoRefresh() {
			    // 先立即刷新一次
			    refreshAllCharts();
			    
			    // 然后每分钟刷新一次
			    setInterval(refreshAllCharts, 60000);
			}
			
			// 刷新所有图表数据
			function refreshAllCharts() {
			    Object.keys(charts).forEach(symbol => {
			        fetchKlineDataX(symbol, charts[symbol].interval);
			        fetchCurrentPrice(symbol);
			    });
			}
			
			// 添加图表函数
			function addChart(symbol) {
			    const chartId = `chart-${symbol}`;
			    const chartBox = $(`
			        <div class="chart-box" id="${chartId}">
			            <div class="chart-header">
			                <div class="symbol-info">
			                    <span class="symbol-name" data-symbol="${symbol}">${symbol}</span>
			                    <div class="price-info">
			                        <span class="price" id="price-${symbol}">--</span>
			                        <span class="price-change" id="change-${symbol}">--</span>
			                    </div>
			                </div>
			                <div class="time-intervals">
			                    ${intervals.map(interval => `
			                        <button class="interval-btn ${interval.default ? 'active' : ''}" data-symbol="${symbol}" data-interval="${interval.value}">${interval.text}</button>
			                    `).join('')}
			                </div>
			            </div>
			            <div class="chart-content"></div>
			        </div>
			    `);
			    
			    // 添加到图表容器（越新的币种越后）
			    $('#chartContainer').append(chartBox);
			    
			    // 初始化图表
			    const chartDom = $(`#${chartId} .chart-content`)[0];
			    const myChart = echarts.init(chartDom);
			    
			    // 默认设置
			    charts[symbol] = {
			        instance: myChart,
			        interval: kedu, // 默认1h时间间隔
			        data: null,
			        lastPrice: null,
			        priceChange: null,
			        dataZoom: [{ startValue: 100, endValue: 199 }] // 默认显示50根K线(200-150=50)
			    };
				console.log(kedu)
			    
			    // 绑定时间间隔切换事件
			    $(`#${chartId} .interval-btn`).click(function() {
			        const symbol = $(this).data('symbol');
			        const interval = $(this).data('interval');
			        
			        // 更新选中状态
			        $(`#${chartId} .interval-btn`).removeClass('active');
			        $(this).addClass('active');
			        
			        // 更新图表间隔
			        charts[symbol].interval = interval;
			        
			        fetchKlineDataX(symbol, interval);
			    });
			    
			    // 绑定币种名称点击事件（跳转币安官网）
			    $(`#${chartId} .symbol-name`).click(function() {
			        const symbol = $(this).data('symbol');
			        window.open(`https://www.binance.com/zh-CN/futures/${symbol}`, '_blank');
			    });
			    
			    // 加载初始数据
			    fetchKlineDataX(symbol, kedu);
			    fetchCurrentPrice(symbol);
			    
			    // 调整图表大小
			    window.addEventListener('resize', function() {
			        myChart.resize();
			    });
			}
			
			// 获取K线数据
			function fetchKlineDataX(symbol, interval) {
				// console.log(symbol,interval)
			    const url = `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=200`;
			    // console.log(url,"++++")
			    $.ajax({
			        url: url,
			        method: 'GET',
			        dataType: 'json',
			        timeout: 10000,
			        beforeSend: function() {
			            const chart = charts[symbol].instance;
			            chart.showLoading({
			                text: '加载中...',
			                color: '#0ecb81',
			                textColor: '#e0e0e0',
			                maskColor: 'rgba(0, 0, 0, 0.3)'
			            });
			        },
			        success: function(data) {
			            if (data && data.length > 0) {
			                processKlineData(symbol, data);
			            } else {
			                throw new Error('返回数据为空');
			            }
			        },
			        error: function(xhr, status, error) {
			            console.error(`获取 ${symbol} K线数据失败:`, error);
			            charts[symbol].instance.hideLoading();
			            
			            // 显示错误信息
			            $(`#price-${symbol}`).html(`
			                <span class="error-message">数据加载失败: ${error}</span>
			            `);
			        }
			    });
			}
			
			// 处理K线数据
			function processKlineData(symbol, rawData) {
			    const chart = charts[symbol];
			    const upColor = '#0ecb81';
			    const downColor = '#f6465d';
			    
			    // 转换数据格式
			    const klineData = rawData.map(item => {
			        const open = parseFloat(item[1]);
			        const close = parseFloat(item[4]);
			        const changePercent = ((close - open) / open * 100).toFixed(2);
			        
			        return {
			            timestamp: item[0],
			            open: open,
			            close: close,
			            low: parseFloat(item[3]),
			            high: parseFloat(item[2]),
			            volume: parseFloat(item[5]),
			            turnover: parseFloat(item[7]),
			            color: open > close ? downColor : upColor,
			            changePercent: changePercent
			        };
			    });
			    
			    // 存储最新价格
			    const lastKline = klineData[klineData.length - 1];
			    chart.lastPrice = lastKline.close;
			    updatePriceDisplay(symbol, lastKline.close, lastKline.open);
			    
			    // 准备ECharts数据
			    const dates = klineData.map(item => {
			        const date = new Date(item.timestamp);
			        return date.toLocaleString('zh-CN', {
			            year: 'numeric',
			            month: '2-digit',
			            day: '2-digit',
			            hour: '2-digit',
			            minute: '2-digit',
			            second: '2-digit',
			            hour12: false
			        }).replace(/\//g, '-');
			    });
			    
			    // 计算要显示的K线数量（最多50根）
			    const totalKlines = klineData.length;
			    const showKlines = Math.min(100, totalKlines);
			    const startValue = totalKlines - showKlines;
			    const endValue = totalKlines - 1;
			    
			    // 设置图表选项（K线图和交易量图在同一option中）
			    const option = {
			        backgroundColor: '#252525',
			        animation: false,
			        tooltip: {
			            trigger: 'axis',
			            axisPointer: {
			                type: 'cross',
			                label: {
			                    backgroundColor: '#6a7985'
			                }
			            },
			            backgroundColor: 'rgba(0,0,0,0.7)',
			            borderColor: '#333',
			            textStyle: {
			                color: '#e0e0e0'
			            },
			            formatter: function(params) {
			                const data = params[0].data;
			                const kline = klineData[params[0].dataIndex];
			                return [
			                    '时间: ' + params[0].axisValue + '<br/>',
			                    '开盘: ' + kline.open.toFixed(4) + '<br/>',
			                    '收盘: ' + data[1] + '<br/>',
			                    '最低: ' + data[2] + '<br/>',
			                    '最高: ' + data[3] + '<br/>',
			                    '涨跌幅: ' + kline.changePercent + '%<br/>',
			                    '交易额: ' + energyback(kline.turnover.toFixed(2))
			                ].join('');
			            }
			        },
			        axisPointer: {
			            link: { xAxisIndex: 'all' },
			            label: {
			                backgroundColor: '#6a7985'
			            }
			        },
			        grid: [
			            {
			                left: '3%',
			                right: '2%',
			                top: '8%',
			                height: '60%',
			                bottom: '30%'
			            },
			            {
			                left: '3%',
			                right: '2%',
			                top: '72%',
			                height: '25%'
			            }
			        ],
			        xAxis: [
			            {
			                type: 'category',
			                data: dates,
			                scale: true,
			                boundaryGap: false,
			                axisLine: { onZero: false },
			                splitLine: { show: false },
			                splitNumber: 20,
			                min: 'dataMin',
			                max: 'dataMax',
			                axisLabel: {
			                    color: '#999',
			                    fontSize: 9,
			                    show: false
			                },
			                axisLine: {
			                    lineStyle: {
			                        color: '#444'
			                    }
			                }
			            },
			            {
			                type: 'category',
			                gridIndex: 1,
			                data: dates,
			                scale: true,
			                boundaryGap: false,
			                axisLine: { onZero: false },
			                axisTick: { show: false },
			                splitLine: { show: false },
			                axisLabel: {
			                    color: '#999',
			                    fontSize: 9
			                },
			                axisLine: {
			                    lineStyle: {
			                        color: '#444'
			                    }
			                }
			            }
			        ],
			        yAxis: [
			            {
			                scale: true,
			                splitArea: {
			                    show: true,
			                    areaStyle: {
			                        color: ['rgba(255,255,255,0.02)', 'rgba(0,0,0,0)']
			                    }
			                },
			                axisLabel: {
			                    color: '#999',
			                    fontSize: 9,
			                    inside: true
			                },
			                splitLine: {
			                    lineStyle: {
			                        color: '#333'
			                    }
			                },
			                axisLine: {
			                    lineStyle: {
			                        color: '#444'
			                    }
			                }
			            },
			            {
			                scale: true,
			                gridIndex: 1,
			                splitNumber: 2,
			                axisLabel: { show: false },
			                axisLine: { show: false },
			                axisTick: { show: false },
			                splitLine: { show: false }
			            }
			        ],
			        dataZoom: [
			            {
			                type: 'inside',
			                xAxisIndex: [0, 1],
			                startValue: startValue,
			                endValue: endValue,
			                filterMode: 'filter',
			                zoomLock: false
			            }
			        ],
			        series: [
			            {
			                name: symbol,
			                type: 'candlestick',
			                data: klineData.map(item => {
			                    return [item.open, item.close, item.low, item.high];
			                }),
			                itemStyle: {
			                    color: upColor,
			                    color0: downColor,
			                    borderColor: upColor,
			                    borderColor0: downColor,
			                    borderWidth: 1
			                },
			                barWidth: '60%',
			                barCategoryGap: '20%'
			            },
			            {
			                name: '成交量',
			                type: 'bar',
			                xAxisIndex: 1,
			                yAxisIndex: 1,
			                data: klineData.map((item, index) => {
			                    return {
			                        value: item.volume,
			                        itemStyle: {
			                            color: item.color
			                        }
			                    };
			                }),
			                barWidth: '60%',
			                barCategoryGap: '20%'
			            }
			        ]
			    };
			    
			    chart.instance.setOption(option);
			    chart.instance.hideLoading();
			    chart.data = klineData;
			    
			    // 监听数据缩放事件
			    chart.instance.on('dataZoom', function(params) {
			        let zoomData;
			        
			        if (params.batch) {
			            zoomData = params.batch.map(item => ({
			                startValue: item.startValue,
			                endValue: item.endValue
			            }));
			        } else {
			            zoomData = [{
			                startValue: params.startValue,
			                endValue: params.endValue
			            }];
			        }
			        
			        charts[symbol].dataZoom = zoomData;
			    });
			}
			
			// 获取当前价格
			function fetchCurrentPrice(symbol) {
				// console.log("price")
			    const url = `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${symbol}`;
			    
			    $.ajax({
			        url: url,
			        method: 'GET',
			        dataType: 'json',
			        timeout: 5000,
			        success: function(data) {
			            const price = parseFloat(data.price);
			            updatePriceDisplay(symbol, price);
			        },
			        error: function(xhr, status, error) {
			            console.error(`获取 ${symbol} 当前价格失败:`, error);
			        }
			    });
			}
			
			// 更新价格显示
			function updatePriceDisplay(symbol, currentPrice, openPrice) {
			    const chart = charts[symbol];
			    if (!chart) return;
			    
			    if (chart.lastPrice) {
			        const change = currentPrice - chart.lastPrice;
			        const changePercent = (change / chart.lastPrice * 100).toFixed(2);
			        
			        $(`#price-${symbol}`).text(currentPrice.toFixed(4));
			        $(`#change-${symbol}`).html(`
			            <span class="${change >= 0 ? 'price-up' : 'price-down'}">
			                ${change >= 0 ? '+' : ''}${change.toFixed(4)} (${changePercent}%)
			            </span>
			        `);
			    } else {
			        $(`#price-${symbol}`).text(currentPrice.toFixed(4));
			        $(`#change-${symbol}`).text('--');
			    }
			    
			    chart.lastPrice = currentPrice;
			}
			function energy(str){
				var num=parseInt(str);
				if (str.indexOf("K")>-1){
					return 1000*num;
				}else if(str.indexOf("M")>-1){
					return 1000000*num;
				}else if(str.indexOf("B")>-1){
					return 1000000000*num;
				}
			}
			function energyback(num){
				var aaa=num;
				if (typeof value !== 'number') {
				        aaa=Number(aaa);
				    }
				
				if(num/1000000000>=1){
					return (num/1000000000).toFixed(2)+"B";
				}else if(num/1000000>=1){
					return (num/1000000).toFixed(2)+"M";
				}else if(num/1000>=1){
					return (num/1000).toFixed(2)+"K"
				}else{
					return num
				}
			}